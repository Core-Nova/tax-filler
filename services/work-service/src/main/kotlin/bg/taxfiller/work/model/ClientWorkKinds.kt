package bg.taxfiller.work.model

import bg.taxfiller.records.StateMachine
import bg.taxfiller.records.Tone
import bg.taxfiller.records.Transition
import java.util.UUID

/**
 * Document request (demo `LIFE.req`): sent → viewed (the client opened it) → partial → complete, cancelled on the side
 * and reopened to sent. `partial` and `complete` are not member moves: marking an item received makes them ([receipts],
 * the last item makes it complete). Its items live in `data.items`, each with a server-made id.
 */
object RequestKind : RecordKind {
    const val SENT = "sent"
    const val VIEWED = "viewed"
    const val PARTIAL = "partial"
    const val COMPLETE = "complete"
    const val CANCELLED = "cancelled"

    const val ITEMS = "items"
    const val REMINDERS = "reminders"

    /** Server-kept (AF09): the day the request went out, scheduled reminders sent since, the day the client was last reminded. */
    const val SENT_ON = "sentOn"
    const val AUTO_REMINDERS = "autoReminders"
    const val LAST_REMINDER_ON = "lastReminderOn"

    /** Server-kept (AF58): `return` for the one request of a return (synced from filing), else absent (general); its case. */
    const val KIND = "kind"
    const val KIND_RETURN = "return"
    const val CASE_ID = "caseId"

    /** Server-kept (TX04): the job template whose document list it is; one per job. */
    const val TEMPLATE_ID = "templateId"

    /** The statuses in which items may still arrive and the client is reminded. */
    val OPEN = setOf(SENT, VIEWED, PARTIAL)

    override val type = "request"
    override val table = RecordTables.REQUEST
    override val initialStatus = SENT
    override val writePermission = WorkPermissions.JOB_WRITE
    override val readOnlyFields = setOf(REMINDERS, SENT_ON, AUTO_REMINDERS, LAST_REMINDER_ON, KIND, CASE_ID, TEMPLATE_ID)

    override val machine =
        StateMachine<TransitionContext>(
            type,
            mapOf(SENT to Tone.INFO, VIEWED to Tone.INFO, PARTIAL to Tone.WARNING, COMPLETE to Tone.SUCCESS, CANCELLED to Tone.NEUTRAL),
            listOf(
                Transition("view", setOf(SENT), VIEWED, WorkPermissions.JOB_WRITE),
                Transition("cancel", OPEN, CANCELLED, WorkPermissions.JOB_WRITE),
                Transition("reopen", setOf(CANCELLED), SENT, WorkPermissions.JOB_WRITE),
            ),
        )

    /** What an item marked received does to the request (by a member or `document.received`), the service's own move. */
    val receipts =
        StateMachine<TransitionContext>(
            type,
            machine.statuses.associateWith { machine.status(it).tone },
            listOf(
                Transition("receive", OPEN, PARTIAL, WorkPermissions.JOB_WRITE, automatic = ITEM_RECEIVED),
                Transition("complete", OPEN, COMPLETE, WorkPermissions.JOB_WRITE, automatic = ITEM_RECEIVED),
                // AF58: a line of a complete request is needed again (a file sent back, the sync's new line)
                Transition("reopen-line", setOf(COMPLETE), PARTIAL, WorkPermissions.JOB_WRITE, automatic = ITEM_CHANGED),
            ),
            isSystem = { true },
        )

    override val otherMoves get() = listOf(receipts)

    private const val ITEM_RECEIVED = "request_item.received"
    private const val ITEM_CHANGED = "request_item.changed"
}

/**
 * Meeting (demo `LIFE.meet`): scheduled (invite sent) → accepted → done (notes saved, optional `input.notes`),
 * cancelled from scheduled or accepted and rescheduled from cancelled. A meeting may book a free slot (`slotId`);
 * cancelling or deleting it frees the slot.
 */
object MeetingKind : RecordKind {
    const val SCHEDULED = "scheduled"
    const val ACCEPTED = "accepted"
    const val DONE = "done"
    const val CANCELLED = "cancelled"

    const val NOTES = "notes"
    const val SLOT_ID = "slotId"

    override val type = "meeting"
    override val table = RecordTables.MEETING
    override val initialStatus = SCHEDULED
    override val writePermission = WorkPermissions.MEETING_WRITE

    override val machine =
        StateMachine<TransitionContext>(
            type,
            mapOf(SCHEDULED to Tone.INFO, ACCEPTED to Tone.SUCCESS, DONE to Tone.SUCCESS, CANCELLED to Tone.NEUTRAL),
            listOf(
                Transition("accept", setOf(SCHEDULED), ACCEPTED, WorkPermissions.MEETING_WRITE),
                Transition("done", setOf(ACCEPTED), DONE, WorkPermissions.MEETING_WRITE, listOf(NOTES)),
                Transition("cancel", setOf(SCHEDULED, ACCEPTED), CANCELLED, WorkPermissions.MEETING_WRITE),
                Transition("reschedule", setOf(CANCELLED), SCHEDULED, WorkPermissions.MEETING_WRITE),
            ),
        )
}

/**
 * Booking slot: a member's free time (free → booked when a meeting takes it, free again when the meeting is cancelled
 * or deleted). No moves of its own, no edit; firm-wide (no client). One slot per member and start (409 `duplicate`).
 */
object SlotKind : RecordKind {
    const val FREE = "free"
    const val BOOKED = "booked"

    const val MEETING_ID = "meetingId"

    override val type = "slot"
    override val table = RecordTables.SLOT
    override val initialStatus = FREE
    override val writePermission = WorkPermissions.MEETING_WRITE
    override val readOnlyFields = setOf(MEETING_ID)
    override val editable = false

    override val machine = StateMachine<TransitionContext>(type, mapOf(FREE to Tone.SUCCESS, BOOKED to Tone.INFO), emptyList())

    /** A meeting takes a free slot and gives it back when cancelled or deleted: the service's own moves. */
    val bookings =
        StateMachine<TransitionContext>(
            type,
            mapOf(FREE to Tone.SUCCESS, BOOKED to Tone.INFO),
            listOf(
                Transition("book", setOf(FREE), BOOKED, WorkPermissions.MEETING_WRITE, automatic = "meeting.booked"),
                Transition("free", setOf(BOOKED), FREE, WorkPermissions.MEETING_WRITE, automatic = "meeting.cancelled"),
            ),
            isSystem = { true },
        )

    override val otherMoves get() = listOf(bookings)

    override fun clientOf(record: StoredRecord): UUID? = null
}

/**
 * NRA letter (demo `LIFE.nra`): received → drafting (the reply) → approval (waiting for the partner) → filed (approved
 * and filed with the KEP) → closed (the NRA confirmed). Back to received from drafting; the partner sends back to
 * drafting (`input.comment`, kept as the history note). Whoever approves is not the letter's owner
 * (`reviewer_must_differ`) and is stored as `partnerApprovedBy`. Letters stay in the register (no delete).
 */
object NraLetterKind : RecordKind {
    const val RECEIVED = "received"
    const val DRAFTING = "drafting"
    const val APPROVAL = "approval"
    const val FILED = "filed"
    const val CLOSED = "closed"

    const val OWNER_ID = "ownerId"
    const val PARTNER_APPROVED_BY = "partnerApprovedBy"
    const val COMMENT = "comment"

    override val type = "nra_letter"
    override val table = RecordTables.NRA_LETTER
    override val initialStatus = RECEIVED
    override val writePermission = WorkPermissions.JOB_WRITE
    override val readOnlyFields = setOf(PARTNER_APPROVED_BY)
    override val deletable = false

    private val tones =
        mapOf(RECEIVED to Tone.DANGER, DRAFTING to Tone.WARNING, APPROVAL to Tone.WARNING, FILED to Tone.INFO, CLOSED to Tone.SUCCESS)

    override val machine =
        StateMachine<TransitionContext>(
            type,
            tones,
            listOf(
                Transition("start", setOf(RECEIVED), DRAFTING, WorkPermissions.JOB_WRITE),
                Transition("back", setOf(DRAFTING), RECEIVED, WorkPermissions.JOB_WRITE),
                Transition("toapproval", setOf(DRAFTING), APPROVAL, WorkPermissions.JOB_WRITE),
                Transition("sendback", setOf(APPROVAL), DRAFTING, WorkPermissions.JOB_REVIEW, listOf(COMMENT)),
                Transition("approve", setOf(APPROVAL), FILED, WorkPermissions.JOB_REVIEW, guard = ::callerIsNotOwner),
                Transition("close", setOf(FILED), CLOSED, WorkPermissions.JOB_WRITE),
            ),
        )

    /** The partner who approves is not the one who drafted the reply, unless they are alone in the firm. */
    private fun callerIsNotOwner(context: TransitionContext): String? = context.refuseAuthor(OWNER_ID)
}

/**
 * Client approval (demo `LIFE.appr`): sent (waiting for the client) → approved, or query (the client asked a
 * question) and sent again (`resend`). The client's answer is not a member's move: it comes through
 * `POST /v1/approvals/{id}/answer` with `portal.approve` ([answers]). An approved answer moves the job on.
 */
object ApprovalKind : RecordKind {
    const val SENT = "sent"
    const val APPROVED = "approved"
    const val QUERY = "query"

    const val JOB_ID = "jobId"
    const val QUESTION = "question"
    const val ANSWERED_AT = "answeredAt"
    const val REMINDERS = "reminders"

    override val type = "approval"
    override val table = RecordTables.APPROVAL
    override val initialStatus = SENT
    override val writePermission = WorkPermissions.JOB_WRITE
    const val CASE_ID = "caseId"

    override val readOnlyFields = setOf(QUESTION, ANSWERED_AT, REMINDERS, CASE_ID)

    private val tones = mapOf(SENT to Tone.WARNING, APPROVED to Tone.SUCCESS, QUERY to Tone.DANGER)

    override val machine =
        StateMachine<TransitionContext>(
            type,
            tones,
            listOf(Transition("resend", setOf(QUERY), SENT, WorkPermissions.JOB_WRITE)),
        )

    /** The client's answers (`approve`, `question`), decided with `portal.approve` on the approval's client. */
    val answers =
        StateMachine<TransitionContext>(
            type,
            tones,
            listOf(
                Transition("approve", setOf(SENT), APPROVED, WorkPermissions.PORTAL_APPROVE),
                Transition("question", setOf(SENT), QUERY, WorkPermissions.PORTAL_APPROVE, listOf(QUESTION)),
            ),
        )

    override val otherMoves get() = listOf(answers)
}
