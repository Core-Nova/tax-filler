package bg.taxfiller.work.service

import bg.taxfiller.web.ConflictException
import bg.taxfiller.web.ForbiddenException
import bg.taxfiller.web.NotFoundException
import bg.taxfiller.work.model.AttendeeKind
import bg.taxfiller.work.model.AttendeeRef
import bg.taxfiller.work.model.CalendarMeeting
import bg.taxfiller.work.model.CalendarRules
import bg.taxfiller.work.model.Caller
import bg.taxfiller.work.model.MeetingAttendee
import bg.taxfiller.work.model.MeetingInput
import bg.taxfiller.work.model.MeetingStatus
import bg.taxfiller.work.model.Response
import bg.taxfiller.work.model.ValidationFailedException
import bg.taxfiller.work.model.WorkPermissions
import bg.taxfiller.work.repository.CalendarStore
import bg.taxfiller.work.repository.CalendarViewer
import java.time.Clock
import java.util.UUID

/** Who may be invited: the firm's active members and the portal contacts of a client group (account ids). */
interface AttendeeDirectory {
    fun activeMembers(firmId: UUID): Set<String>

    fun contacts(
        firmId: UUID,
        clientId: UUID,
    ): Set<String>
}

/** What a meeting change needs besides the store: who is a client, who may be invited, and the outbox of invitations. */
class CalendarParts(
    val clients: ClientReferences,
    val directory: AttendeeDirectory,
    val invites: MeetingInvites,
)

/**
 * Calendar meetings (AF16, flag `firm.calendar`): a member books a meeting with colleagues and a client's contacts. The
 * organiser (or a partner, `firm.manage`) changes or cancels it; every change to what an invitation says (time, zone,
 * title, place, link) raises `sequence` and sends the attendees a new `.ics` by notification-service (their old answer links
 * then say 410 `link_superseded`); a time change asks everyone to answer again; people added are invited at the current
 * sequence and people taken off get a cancellation. An invited member answers for themselves;
 * contacts answer through the signed link in their mail ([RsvpService]). A meeting of a restricted client the caller is not
 * assigned to is 404. Nothing here puts the title in an event or a log.
 */
class CalendarMeetingService(
    private val transactions: FirmTransactions,
    private val store: CalendarStore,
    private val parts: CalendarParts,
    private val clock: Clock,
) {
    fun create(
        caller: Caller,
        input: MeetingInput,
    ): CalendarMeeting {
        val now = clock.instant()
        return transactions.inFirm(caller.firmId) {
            val draft = checked(caller, input)
            val meeting =
                CalendarMeeting(
                    id = UUID.randomUUID(),
                    firmId = caller.firmId,
                    organiserId = caller.sub,
                    clientId = input.clientId,
                    title = draft.title,
                    start = input.start!!,
                    end = input.end!!,
                    timeZone = draft.zone,
                    location = draft.place,
                    videoUrl = draft.video,
                    reminders = draft.reminders,
                    status = MeetingStatus.SCHEDULED,
                    sequence = 0,
                    version = 1,
                    attendees = draft.attendees,
                    createdAt = now,
                    updatedAt = now,
                )
            store.insert(meeting)
            parts.invites.invite(meeting, meeting.attendees.map { it.accountId })
            meeting
        }
    }

    fun get(
        caller: Caller,
        id: UUID,
    ): CalendarMeeting = transactions.inFirm(caller.firmId) { visible(caller, store.find(caller.firmId, id, false)) }

    fun update(
        caller: Caller,
        id: UUID,
        input: MeetingInput,
    ): CalendarMeeting =
        transactions.inFirm(caller.firmId) {
            val before = organised(caller, store.find(caller.firmId, id, true))
            if (before.cancelled) throw ConflictException("cancelled")
            val draft = checked(caller, input.copy(clientId = input.clientId ?: before.clientId), before)
            val timeChanged = input.start != before.start || input.end != before.end || draft.zone != before.timeZone
            val kept = draft.attendees.map { if (timeChanged) it.copy(response = Response.NEEDS_ACTION, respondedAt = null) else it }
            val after =
                before.copy(
                    clientId = input.clientId ?: before.clientId,
                    title = draft.title,
                    start = input.start!!,
                    end = input.end!!,
                    timeZone = draft.zone,
                    location = draft.place,
                    videoUrl = draft.video,
                    reminders = draft.reminders,
                    attendees = kept,
                    version = before.version + 1,
                    updatedAt = clock.instant(),
                )
            announce(before, after)
        }

    fun cancel(
        caller: Caller,
        id: UUID,
    ): CalendarMeeting =
        transactions.inFirm(caller.firmId) {
            val before = organised(caller, store.find(caller.firmId, id, true))
            if (before.cancelled) return@inFirm before
            val after =
                before.copy(
                    status = MeetingStatus.CANCELLED,
                    sequence = before.sequence + 1,
                    version = before.version + 1,
                    updatedAt = clock.instant(),
                )
            store.save(after)
            parts.invites.cancel(after, after.attendees.map { it.accountId })
            after
        }

    /** The caller answers for themselves: they must be invited (404 otherwise); a cancelled meeting is 409. */
    fun respond(
        caller: Caller,
        id: UUID,
        response: Response,
    ): CalendarMeeting {
        if (response == Response.NEEDS_ACTION) throw ValidationFailedException("response", "invalid")
        return transactions.inFirm(caller.firmId) {
            val meeting = visible(caller, store.find(caller.firmId, id, true))
            if (meeting.attendee(caller.sub) == null) throw NotFoundException()
            if (meeting.cancelled) throw ConflictException("cancelled")
            val at = clock.instant()
            store.respond(caller.firmId, id, caller.sub, response, at)
            meeting.copy(
                attendees =
                    meeting.attendees.map {
                        if (it.accountId ==
                            caller.sub
                        ) {
                            it.copy(response = response, respondedAt = at)
                        } else {
                            it
                        }
                    },
            )
        }
    }

    /** Saves [after] and tells the people it touches: a new `.ics` for what changed, a cancellation for who was taken off. */
    private fun announce(
        before: CalendarMeeting,
        after: CalendarMeeting,
    ): CalendarMeeting {
        val ids = after.attendees.map { it.accountId }
        val removed = before.attendees.map { it.accountId } - ids.toSet()
        val added = ids - before.attendees.map { it.accountId }.toSet()
        val contentChanged =
            before.title != after.title ||
                before.start != after.start ||
                before.end != after.end ||
                before.timeZone != after.timeZone ||
                before.location != after.location ||
                before.videoUrl != after.videoUrl
        val next = if (contentChanged) after.copy(sequence = before.sequence + 1) else after
        store.save(next)
        if (!contentChanged && removed.isEmpty() && added.isEmpty()) return next
        parts.invites.invite(next, if (contentChanged) ids else added)
        if (removed.isNotEmpty()) parts.invites.cancel(next.copy(attendees = before.attendees.filter { it.accountId in removed }), removed)
        return next
    }

    /** The meeting, or 404 when it is missing or of a restricted client the caller is not assigned to. */
    private fun visible(
        caller: Caller,
        found: CalendarMeeting?,
    ): CalendarMeeting {
        val meeting = found ?: throw NotFoundException()
        val client = meeting.clientId
        val hidden =
            client != null &&
                !meeting.involves(caller.sub) &&
                !caller.may(WorkPermissions.CLIENT_RESTRICTED_READ) &&
                store.hiddenFrom(caller.firmId, client, caller.sub)
        if (hidden) throw NotFoundException()
        return meeting
    }

    private fun organised(
        caller: Caller,
        found: CalendarMeeting?,
    ): CalendarMeeting {
        val meeting = visible(caller, found)
        if (meeting.organiserId != caller.sub && !caller.may(WorkPermissions.FIRM_MANAGE)) throw ForbiddenException("not_organiser")
        return meeting
    }

    private data class Draft(
        val title: String,
        val zone: String,
        val place: String?,
        val video: String?,
        val reminders: List<Int>,
        val attendees: List<MeetingAttendee>,
    )

    /** Every rule of a meeting in one place: fields, the client, and who may be invited. */
    private fun checked(
        caller: Caller,
        input: MeetingInput,
        before: CalendarMeeting? = null,
    ): Draft {
        val title = CalendarRules.title(input.title)
        CalendarRules.period(input.start, input.end)
        if (input.clientId != null && input.clientId != before?.clientId) {
            parts.clients.requireClient(caller, input.clientId, WorkPermissions.MEETING_WRITE)
        }
        val refs =
            input.attendees
                .orEmpty()
                .filter { it.accountId != caller.sub }
                .distinctBy { it.accountId }
        CalendarRules.attendeeCount(refs)
        checkAttendees(caller, input.clientId, refs)
        return Draft(
            title,
            CalendarRules.zone(input.timeZone),
            CalendarRules.place(input.location),
            CalendarRules.videoUrl(input.videoUrl),
            CalendarRules.reminders(input.reminders),
            refs.map { ref -> before?.attendee(ref.accountId) ?: MeetingAttendee(ref.accountId, ref.kind) },
        )
    }

    private fun checkAttendees(
        caller: Caller,
        clientId: UUID?,
        refs: List<AttendeeRef>,
    ) {
        val members = refs.filter { it.kind == AttendeeKind.MEMBER }
        if (members.isNotEmpty() && !parts.directory.activeMembers(caller.firmId).containsAll(members.map { it.accountId })) {
            throw ValidationFailedException("attendees", "not_member")
        }
        val contacts = refs.filter { it.kind == AttendeeKind.CONTACT }
        if (contacts.isEmpty()) return
        if (clientId == null) throw ValidationFailedException("attendees", "client_required")
        if (!parts.directory.contacts(caller.firmId, clientId).containsAll(contacts.map { it.accountId })) {
            throw ValidationFailedException("attendees", "not_contact")
        }
    }

    /** The viewer the store filters restricted clients for. */
    fun viewer(caller: Caller): CalendarViewer = CalendarViewer(caller.sub, caller.may(WorkPermissions.CLIENT_RESTRICTED_READ))
}
