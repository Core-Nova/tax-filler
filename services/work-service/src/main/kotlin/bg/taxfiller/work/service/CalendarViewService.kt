package bg.taxfiller.work.service

import bg.taxfiller.records.AbsenceCover
import bg.taxfiller.work.model.CalendarItem
import bg.taxfiller.work.model.CalendarLayer
import bg.taxfiller.work.model.CalendarMeeting
import bg.taxfiller.work.model.CalendarScope
import bg.taxfiller.work.model.CalendarView
import bg.taxfiller.work.model.Caller
import bg.taxfiller.work.model.DeadlineKind
import bg.taxfiller.work.model.JobKind
import bg.taxfiller.work.model.RecordFilters
import bg.taxfiller.work.model.RecordKind
import bg.taxfiller.work.model.RecordQuery
import bg.taxfiller.work.model.StoredRecord
import bg.taxfiller.work.model.ValidationFailedException
import bg.taxfiller.work.model.WorkPermissions
import bg.taxfiller.work.repository.CalendarStore
import bg.taxfiller.work.repository.CalendarViewer
import bg.taxfiller.work.repository.MemberCalendar
import java.time.LocalDate
import java.time.ZoneId
import java.util.UUID

/**
 * The merged calendar (AF16): meetings of this service, deadlines (AF08: the `deadline` records) and absences (AF05:
 * identity's absence events), for a range of at most [MAX_DAYS] days in Europe/Sofia, as the firm's calendar or the
 * caller's own (`scope=me`: meetings they organise or are invited to, deadlines of jobs they prepare or review, their
 * own absences). Each layer is read the way its own screens read it: restricted clients' deadlines and meetings are left out
 * for a caller who is not assigned to them. Layers the caller does not ask for are not read.
 */
class CalendarViewService(
    private val transactions: FirmTransactions,
    private val store: CalendarStore,
    private val readers: CalendarReaders,
) {
    fun view(
        caller: Caller,
        scope: CalendarScope,
        from: LocalDate,
        to: LocalDate,
        layers: Set<String>,
    ): CalendarView {
        if (to.isBefore(from)) throw ValidationFailedException("to", "before_from")
        if (from.plusDays(MAX_DAYS).isBefore(to)) throw ValidationFailedException("to", "too_long")
        val items = mutableListOf<CalendarItem>()
        if (CalendarLayer.MEETINGS in layers) items += meetings(caller, scope, from, to)
        if (CalendarLayer.DEADLINES in layers) items += deadlines(caller, scope, from, to)
        if (CalendarLayer.ABSENCES in layers) items += absences(caller, scope, from, to)
        return CalendarView(
            scope,
            from,
            to,
            CalendarLayer.ALL.filter { it in layers },
            items.sortedWith(compareBy({ it.date }, { it.start }, { it.layer }, { it.id })),
        )
    }

    private fun meetings(
        caller: Caller,
        scope: CalendarScope,
        from: LocalDate,
        to: LocalDate,
    ): List<CalendarItem> {
        val viewer = CalendarViewer(caller.sub, caller.may(WorkPermissions.CLIENT_RESTRICTED_READ))
        val found =
            transactions.inFirm(caller.firmId) {
                store.between(
                    caller.firmId,
                    startOf(from),
                    startOf(to.plusDays(1)),
                    viewer,
                    if (scope ==
                        CalendarScope.ME
                    ) {
                        caller.sub
                    } else {
                        null
                    },
                )
            }
        return found.map { item(it, caller.sub) }
    }

    private fun item(
        meeting: CalendarMeeting,
        viewer: String,
    ): CalendarItem {
        val zone = ZoneId.of(meeting.timeZone)
        val own = meeting.attendee(viewer)
        return CalendarItem(
            layer = CalendarLayer.MEETINGS,
            id = meeting.id.toString(),
            date =
                meeting.start
                    .atZone(zone)
                    .toLocalDate()
                    .toString(),
            endDate =
                meeting.end
                    .atZone(zone)
                    .toLocalDate()
                    .toString(),
            start = meeting.start,
            end = meeting.end,
            timeZone = meeting.timeZone,
            title = meeting.title,
            status = meeting.status,
            clientId = meeting.clientId?.toString(),
            organiserId = meeting.organiserId,
            response = if (meeting.organiserId == viewer) "accepted" else own?.response?.code,
            hasVideo = meeting.videoUrl != null,
        )
    }

    private fun deadlines(
        caller: Caller,
        scope: CalendarScope,
        from: LocalDate,
        to: LocalDate,
    ): List<CalendarItem> {
        val own = if (scope == CalendarScope.ME) readers.ownJobs(caller) else null
        return readers
            .deadlines(caller, from, to)
            .filter { own == null || it.jobId in own }
            .map { it.item }
    }

    private fun absences(
        caller: Caller,
        scope: CalendarScope,
        from: LocalDate,
        to: LocalDate,
    ): List<CalendarItem> =
        transactions
            .inFirm(caller.firmId) {
                readers.members.absences(caller.firmId, from, to)
            }.filter { scope == CalendarScope.FIRM || it.first == caller.sub }
            .map { (account, row) ->
                CalendarItem(
                    layer = CalendarLayer.ABSENCES,
                    id = row.absenceId.toString(),
                    date = row.fromDate.toString(),
                    endDate = row.toDate.toString(),
                    memberId = account,
                )
            }

    private fun startOf(day: LocalDate) = day.atStartOfDay(AbsenceCover.FIRM_ZONE).toInstant()

    companion object {
        /** The longest range one call may ask for (a calendar month plus its edge weeks). */
        const val MAX_DAYS = 62L
    }
}

/** A deadline of the view with the job it belongs to (for the personal calendar). */
data class DeadlineEntry(
    val item: CalendarItem,
    val jobId: UUID?,
)

/** What the view reads from the records: the deadlines of a range and the jobs a member prepares or reviews (paged to the end). */
class CalendarReaders(
    private val queries: RecordQueryService,
    val members: MemberCalendar,
) {
    /** The deadlines due from [from] to [to] the caller may see (restricted clients left out), every status. */
    fun deadlines(
        caller: Caller,
        from: LocalDate,
        to: LocalDate,
    ): List<DeadlineEntry> =
        pages(DeadlineKind, caller, RecordFilters(dueFrom = from.toString(), dueTo = to.toString()), "due").map { entry(it) }

    /** The ids of the jobs [caller] prepares or reviews (the personal calendar's deadlines). */
    fun ownJobs(caller: Caller): Set<UUID> = pages(JobKind, caller, RecordFilters(assignee = caller.sub), null).map { it.id }.toSet()

    private fun pages(
        kind: RecordKind,
        caller: Caller,
        filters: RecordFilters,
        sort: String?,
    ): List<StoredRecord> {
        val out = mutableListOf<StoredRecord>()
        var cursor: String? = null
        do {
            val page =
                queries.list(
                    kind,
                    caller,
                    RecordQuery(filters = filters, limit = RecordQuery.MAX_LIMIT, cursor = cursor, sort = sort),
                )
            page.items.forEach { out += it.record }
            cursor = page.nextCursor
        } while (cursor != null)
        return out
    }

    private fun entry(record: StoredRecord): DeadlineEntry {
        val data = record.data
        val job = data.path("jobId").asText(null)?.let { runCatching { UUID.fromString(it) }.getOrNull() }
        val item =
            CalendarItem(
                layer = CalendarLayer.DEADLINES,
                id = record.id.toString(),
                date = data.path("due").asText(),
                title = data.path("title").asText(null),
                status = record.status,
                clientId = record.clientId?.toString(),
                ruleKey = data.path("ruleKey").asText(null),
            )
        return DeadlineEntry(item, job)
    }
}
