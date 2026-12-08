package bg.taxfiller.work.service

import bg.taxfiller.records.HistoryPage
import bg.taxfiller.records.IfMatch
import bg.taxfiller.web.NotFoundException
import bg.taxfiller.work.model.Caller
import bg.taxfiller.work.model.IsoWeeks
import bg.taxfiller.work.model.RecordPageView
import bg.taxfiller.work.model.RecordQuery
import bg.taxfiller.work.model.RecordView
import bg.taxfiller.work.model.StoredRecord
import bg.taxfiller.work.model.TimeEntryKind
import bg.taxfiller.work.model.TimesheetKind
import bg.taxfiller.work.model.WorkPermissions
import bg.taxfiller.work.repository.PlanningReader
import java.util.UUID

/** A member's ISO week as a route names it, and who asks. */
data class WeekTarget(
    val caller: Caller,
    val memberId: UUID,
    val week: String,
)

/** What the timesheet service uses besides the record core. */
data class TimesheetPorts(
    val book: TimesheetBook,
    val planning: PlanningReader,
    val permissions: FirmPermissions,
    val transitions: RecordTransitionService,
    val queries: RecordQueryService,
)

/**
 * Weekly timesheets (`/v1/timesheets/{memberId}/{week}`): a member reads their own week; another member's week also
 * needs `time.approve` (otherwise 404). A week is made empty on first read. Its totals (`totalMinutes`,
 * `billableMinutes`) and `entryIds` are counted from the entries whenever it is read. `submit`, `approve` and
 * `sendback` move it with `If-Match` along [TimesheetKind]'s state machine.
 */
class TimesheetService(
    core: RecordCore,
    private val ports: TimesheetPorts,
) {
    private val transactions = core.transactions
    private val views = core.views
    private val rows = core.store.rows

    fun get(target: WeekTarget): RecordView =
        transactions.inFirm(target.caller.firmId) {
            val sheet = readable(target)
            withTotals(views.view(TimesheetKind, target.caller, sheet))
        }

    fun list(
        caller: Caller,
        query: RecordQuery,
    ): RecordPageView {
        IsoWeeks.checked(query.filters.week, WEEK)
        val page = ports.queries.list(TimesheetKind, caller, query)
        return transactions.inFirm(caller.firmId) { page.copy(items = page.items.map(::withTotals)) }
    }

    /** Moves the week to [to] (`submitted`, `approved`, `open`) at the version read. */
    fun move(
        target: WeekTarget,
        to: String,
        input: Map<String, Any?>,
        ifMatch: String?,
    ): RecordView =
        transactions.inFirm(target.caller.firmId) {
            readable(target)
            val current = ports.book.find(target.caller.firmId, target.memberId.toString(), target.week, forUpdate = true)!!
            IfMatch.require(ifMatch, current.version)
            val moved = ports.transitions.moveIn(TimesheetKind, target.caller, current, MoveCommand(to, input, ifMatch))
            withTotals(views.view(TimesheetKind, target.caller, moved))
        }

    fun history(
        target: WeekTarget,
        page: RecordQuery,
    ): HistoryPage {
        val sheet = transactions.inFirm(target.caller.firmId) { readable(target) }
        return ports.queries.history(TimesheetKind, target.caller, sheet.id, page)
    }

    /** The week (made when missing) when the caller may see it: their own, or any with `time.approve`; else 404. */
    private fun readable(target: WeekTarget): StoredRecord {
        IsoWeeks.monday(target.week, WEEK)
        val member = target.memberId.toString()
        if (member != target.caller.sub && !ports.permissions.holds(target.caller, WorkPermissions.TIME_APPROVE)) {
            throw NotFoundException()
        }
        return ports.book.ensure(target.caller, member, target.week)
    }

    /** [view] with the week's totals and entry ids counted from its entries. */
    private fun withTotals(view: RecordView): RecordView {
        val record = view.record
        val member = record.data.path(TimesheetKind.MEMBER_ID).asText()
        val entries = ports.planning.entriesOfWeek(record.firmId, member, record.data.path(TimesheetKind.WEEK).asText()).map(rows::toModel)
        val minutes = entries.map { it.data.path(TimeEntryKind.MINUTES).asInt(0) to it.data.path(TimeEntryKind.BILLABLE).asBoolean(true) }
        val data = record.data.deepCopy()
        val ids = data.putArray(ENTRY_IDS)
        entries.forEach { ids.add(it.id.toString()) }
        data.put(TOTAL_MINUTES, minutes.sumOf { it.first })
        data.put(BILLABLE_MINUTES, minutes.filter { it.second }.sumOf { it.first })
        return view.copy(record = record.copy(data = data))
    }

    private companion object {
        const val WEEK = "week"
        const val ENTRY_IDS = "entryIds"
        const val TOTAL_MINUTES = "totalMinutes"
        const val BILLABLE_MINUTES = "billableMinutes"
    }
}
