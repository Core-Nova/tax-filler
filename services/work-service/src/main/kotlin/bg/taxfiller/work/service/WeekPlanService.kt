package bg.taxfiller.work.service

import bg.taxfiller.common.WeekCapacity
import bg.taxfiller.security.authz.Permission
import bg.taxfiller.web.NotFoundException
import bg.taxfiller.web.authz.PermissionGuard
import bg.taxfiller.work.model.Caller
import bg.taxfiller.work.model.CapacityQuery
import bg.taxfiller.work.model.IsoWeeks
import bg.taxfiller.work.model.JobKind
import bg.taxfiller.work.model.PlannerItem
import bg.taxfiller.work.model.PlannerMember
import bg.taxfiller.work.model.PlannerMove
import bg.taxfiller.work.model.PlannerWeek
import bg.taxfiller.work.model.RecordFilters
import bg.taxfiller.work.model.RecordKind
import bg.taxfiller.work.model.RecordQuery
import bg.taxfiller.work.model.StoredRecord
import bg.taxfiller.work.model.TaskKind
import bg.taxfiller.work.model.ValidationFailedException
import bg.taxfiller.work.model.WorkPermissions
import bg.taxfiller.work.repository.ListFilter
import bg.taxfiller.work.repository.MemberCalendar
import com.fasterxml.jackson.databind.ObjectMapper
import java.math.BigDecimal
import java.time.LocalDate

/** What the planner needs besides capacity and records: who is an active member, the permission guard and JSON. */
data class PlannerPorts(
    val members: MemberCalendar,
    val guard: PermissionGuard,
    val json: ObjectMapper,
)

/**
 * AF36 (flag `firm.reports`): the planner. [week] shows, per active member, the week's capacity against the hours planned
 * (the formula of [CapacityService]) and the open jobs (by preparer) and tasks (by assignee) due that week, with the work
 * nobody has apart; work of restricted clients the caller may not see is left out of the items, as in every list.
 * [move] hands one job or task to another active member through the ordinary edit of the record, so the rules of the
 * type (a reviewer is never the preparer, a preparer is fixed from review on, a locked record does not change), the
 * history line, `work.job.assigned.v1` and the planned-hours events are the same as for any reassignment. Only an
 * active member of the firm can be given work (400 `not_member`); the route is for `firm.manage`.
 */
class WeekPlanService(
    private val capacity: CapacityService,
    private val core: RecordCore,
    private val commands: RecordCommandService,
    private val ports: PlannerPorts,
) {
    private val store = core.store
    private val transactions = core.transactions

    fun week(
        caller: Caller,
        week: String?,
    ): PlannerWeek {
        val key = week ?: throw ValidationFailedException(WEEK, "required")
        val monday = IsoWeeks.monday(key, WEEK)
        val sunday = monday.plusDays(WeekCapacity.DAYS_IN_WEEK - 1)
        val lines = capacity.report(caller, CapacityQuery(monday, sunday, null))
        val items =
            transactions.inFirm(caller.firmId) {
                itemsOf(JobKind, caller, monday, sunday) +
                    itemsOf(TaskKind, caller, monday, sunday)
            }
        val members =
            lines.map { line ->
                val own = items.filter { it.first == line.memberId }.map { it.second }
                PlannerMember(line.memberId, line.capacityHours, line.plannedHours, line.absenceHours, own)
            }
        val unassigned = items.filter { it.first == null }.map { it.second }
        return PlannerWeek(key, members, unassigned)
    }

    /** Hands [move]'s job or task to the member; returns the record's new version. */
    fun move(
        caller: Caller,
        move: PlannerMove,
    ): Int {
        val kind = kindOf(move.kind)
        val field = if (kind == JobKind) JobKind.PREPARER_ID else TaskKind.ASSIGNEE_ID
        return transactions.inFirm(caller.firmId) {
            val current =
                store.reader.findForUpdate(kind.table, caller.firmId, move.id)?.let(store.rows::toModel) ?: throw NotFoundException()
            caller.principal?.let {
                ports.guard.require(it, Permission.fromKey(kind.writePermission)!!, ClientReferences.resourceOf(kind, current))
            }
            core.views.requireUnlocked(kind, current)
            if (move.memberId.toString() !in ports.members.activeMembers(caller.firmId)) {
                throw ValidationFailedException(MEMBER_ID, "not_member")
            }
            val patch = ports.json.createObjectNode().put(field, move.memberId.toString())
            commands.editIn(kind, caller, current, patch).version
        }
    }

    private fun kindOf(key: String): RecordKind =
        when (key) {
            JOB -> JobKind
            TASK -> TaskKind
            else -> throw ValidationFailedException(KIND, "invalid")
        }

    /** The open records of [kind] due in the week the caller may see, each with the account id they are assigned to (or null). */
    private fun itemsOf(
        kind: RecordKind,
        caller: Caller,
        monday: LocalDate,
        sunday: LocalDate,
    ): List<Pair<String?, PlannerItem>> {
        val query =
            RecordQuery(filters = RecordFilters(dueFrom = monday.toString(), dueTo = sunday.toString()), limit = RecordQuery.MAX_LIMIT)
        val see = caller.may(WorkPermissions.CLIENT_RESTRICTED_READ)
        val rows = mutableListOf<StoredRecord>()
        for (page in 0 until MAX_PAGES) {
            val found = store.reader.page(kind.table, caller.firmId, ListFilter(query, page * RecordQuery.MAX_LIMIT, caller.sub, see))
            rows += found.take(RecordQuery.MAX_LIMIT).map(store.rows::toModel)
            if (found.size <= RecordQuery.MAX_LIMIT) break
        }
        val closed = if (kind == JobKind) JOB_CLOSED else TASK_CLOSED
        val field = if (kind == JobKind) JobKind.PREPARER_ID else TaskKind.ASSIGNEE_ID
        return rows.filter { it.status !in closed }.map { record ->
            record.data
                .path(field)
                .asText("")
                .ifBlank { null } to itemOf(kind, record)
        }
    }

    private fun itemOf(
        kind: RecordKind,
        record: StoredRecord,
    ): PlannerItem {
        val left =
            if (kind == JobKind) {
                WeekCapacity.hoursLeft(decimalIn(record, BUDGET_HOURS), decimalIn(record, SPENT_HOURS)).takeIf {
                    decimalIn(record, BUDGET_HOURS) !=
                        null
                }
            } else {
                null
            }
        val due =
            record.data
                .path(DUE)
                .asText("")
                .let { runCatching { LocalDate.parse(it) }.getOrNull() }
        return PlannerItem(kind.type, record.id, record.data.path(TITLE).asText(""), kind.clientOf(record), due, record.status, left)
    }

    private fun decimalIn(
        record: StoredRecord,
        field: String,
    ): BigDecimal? =
        record.data
            .path(field)
            .takeIf { it.isNumber }
            ?.decimalValue()

    private companion object {
        const val WEEK = "week"
        const val KIND = "kind"
        const val MEMBER_ID = "memberId"
        const val JOB = "job"
        const val TASK = "task"
        const val DUE = "due"
        const val TITLE = "title"
        const val BUDGET_HOURS = "budgetHours"
        const val SPENT_HOURS = "spentHours"
        const val MAX_PAGES = 5
        val JOB_CLOSED = setOf(JobKind.FILED, JobKind.INVOICED)
        val TASK_CLOSED = setOf(TaskKind.DONE, TaskKind.CANCELLED)
    }
}
