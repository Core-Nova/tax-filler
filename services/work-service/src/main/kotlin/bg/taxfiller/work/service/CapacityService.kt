package bg.taxfiller.work.service

import bg.taxfiller.common.AbsenceDays
import bg.taxfiller.common.WeekCapacity
import bg.taxfiller.work.entity.MemberAbsenceRow
import bg.taxfiller.work.model.Caller
import bg.taxfiller.work.model.CapacityLine
import bg.taxfiller.work.model.CapacityQuery
import bg.taxfiller.work.model.IsoWeeks
import bg.taxfiller.work.model.JobKind
import bg.taxfiller.work.model.StoredRecord
import bg.taxfiller.work.model.ValidationFailedException
import bg.taxfiller.work.repository.PlanningReader
import java.math.BigDecimal
import java.math.RoundingMode
import java.time.LocalDate
import java.util.UUID

/**
 * Capacity per member and ISO week (a read model, nothing stored): [hoursPerDay] on each working day (Monday to
 * Friday; public holidays are not known here) less the days of identity's absences, against the hours planned: the
 * budget not yet spent (`budgetHours` − `spentHours`, the time logged) of the member's open jobs (as preparer) due that
 * week. Members are the firm's active members, plus anyone preparing a job due in the range. At most 26 weeks. The
 * formula is libs/common's [WeekCapacity], shared with insights-service's planner. With the firm's capacity settings (AF36)
 * a member's day is a fifth of their weekly hours: their own, else the firm's default, else [hoursPerDay] times five.
 */
class CapacityService(
    private val transactions: FirmTransactions,
    private val stores: CapacityStores,
    private val planning: PlanningReader,
    private val store: RecordStore,
    private val hoursPerDay: BigDecimal,
) {
    fun report(
        caller: Caller,
        query: CapacityQuery,
    ): List<CapacityLine> {
        val from = query.from ?: throw ValidationFailedException(FROM, "required")
        val to = query.to ?: throw ValidationFailedException(TO, "required")
        if (to.isBefore(from)) throw ValidationFailedException(TO, "before_start")
        val first = WeekCapacity.mondayOf(from)
        val weeks = generateSequence(first) { it.plusWeeks(1) }.takeWhile { !it.isAfter(to) }.toList()
        if (weeks.size > MAX_WEEKS) throw ValidationFailedException(TO, "too_long")
        val last = weeks.last().plusDays(WeekCapacity.DAYS_IN_WEEK - 1)
        return transactions.inFirm(caller.firmId) {
            val jobs = planning.openJobsDue(caller.firmId, first, last).map(store.rows::toModel)
            val absences = stores.calendar.absences(caller.firmId, first, last)
            val hours = stores.settings.settings(caller.firmId)
            membersOf(caller, query.member, jobs).flatMap { member ->
                val away = absences.filter { it.first == member }.map { it.second }
                val perDay = hours.weeklyHours(member, hoursPerDay * WORKING_DAYS).divide(WORKING_DAYS, HOURS_SCALE, RoundingMode.HALF_UP)
                weeks.map { monday -> line(member, monday, away, jobs, perDay) }
            }
        }
    }

    private fun membersOf(
        caller: Caller,
        member: UUID?,
        jobs: List<StoredRecord>,
    ): List<String> {
        if (member != null) return listOf(member.toString())
        val preparers = jobs.mapNotNull { it.data.path(JobKind.PREPARER_ID).asText(null) }
        return (stores.calendar.activeMembers(caller.firmId) + preparers).distinct().sorted()
    }

    private fun line(
        member: String,
        monday: LocalDate,
        away: List<MemberAbsenceRow>,
        jobs: List<StoredRecord>,
        hoursPerDay: BigDecimal,
    ): CapacityLine {
        val sunday = monday.plusDays(WeekCapacity.DAYS_IN_WEEK - 1)
        val planned =
            jobs
                .filter { it.data.path(JobKind.PREPARER_ID).asText("") == member }
                .filter { job -> LocalDate.parse(job.data.path(DUE).asText()).let { !it.isBefore(monday) && !it.isAfter(sunday) } }
                .sumOf(::hoursLeft)
        val week = WeekCapacity.of(monday, hoursPerDay, away.map { AbsenceDays(it.fromDate, it.toDate) }, planned)
        return CapacityLine(member, IsoWeeks.of(monday), week.capacityHours, week.plannedHours, week.absenceHours)
    }

    /** The job's budget not yet spent, never below zero (no budget: nothing planned), by the shared formula. */
    private fun hoursLeft(job: StoredRecord): BigDecimal = WeekCapacity.hoursLeft(decimalIn(job, BUDGET_HOURS), decimalIn(job, SPENT_HOURS))

    private fun decimalIn(
        job: StoredRecord,
        field: String,
    ): BigDecimal? =
        job.data
            .path(field)
            .takeIf { it.isNumber }
            ?.decimalValue()

    private companion object {
        const val FROM = "from"
        const val TO = "to"
        const val DUE = "due"
        const val BUDGET_HOURS = "budgetHours"
        const val SPENT_HOURS = "spentHours"
        const val MAX_WEEKS = 26
        const val HOURS_SCALE = 4
        val WORKING_DAYS: BigDecimal = BigDecimal.valueOf(5)
    }
}
