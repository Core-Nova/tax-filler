package bg.taxfiller.work.service

import bg.taxfiller.work.entity.MemberAbsenceRow
import bg.taxfiller.work.model.Caller
import bg.taxfiller.work.model.CapacityLine
import bg.taxfiller.work.model.CapacityQuery
import bg.taxfiller.work.model.IsoWeeks
import bg.taxfiller.work.model.JobKind
import bg.taxfiller.work.model.StoredRecord
import bg.taxfiller.work.model.ValidationFailedException
import bg.taxfiller.work.repository.MemberCalendar
import bg.taxfiller.work.repository.PlanningReader
import java.math.BigDecimal
import java.time.DayOfWeek
import java.time.LocalDate
import java.time.temporal.TemporalAdjusters
import java.util.UUID

/**
 * Capacity per member and ISO week (a read model, nothing stored): [hoursPerDay] on each working day (Monday to
 * Friday; public holidays are not known here) less the days of identity's absences, against the hours planned: the
 * budget not yet spent (`budgetHours` − `spentHours`, the time logged) of the member's open jobs (as preparer) due that
 * week. Members are the firm's active members, plus anyone preparing a job due in the range. At most 26 weeks.
 */
class CapacityService(
    private val transactions: FirmTransactions,
    private val calendar: MemberCalendar,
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
        val first = from.with(TemporalAdjusters.previousOrSame(DayOfWeek.MONDAY))
        val weeks = generateSequence(first) { it.plusWeeks(1) }.takeWhile { !it.isAfter(to) }.toList()
        if (weeks.size > MAX_WEEKS) throw ValidationFailedException(TO, "too_long")
        val last = weeks.last().plusDays(DAYS_IN_WEEK - 1)
        return transactions.inFirm(caller.firmId) {
            val jobs = planning.openJobsDue(caller.firmId, first, last).map(store.rows::toModel)
            val absences = calendar.absences(caller.firmId, first, last)
            membersOf(caller, query.member, jobs).flatMap { member ->
                val away = absences.filter { it.first == member }.map { it.second }
                weeks.map { monday -> line(member, monday, away, jobs) }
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
        return (calendar.activeMembers(caller.firmId) + preparers).distinct().sorted()
    }

    private fun line(
        member: String,
        monday: LocalDate,
        away: List<MemberAbsenceRow>,
        jobs: List<StoredRecord>,
    ): CapacityLine {
        val workdays = (0L until WORKDAYS).map { monday.plusDays(it) }
        val absent = workdays.count { day -> away.any { !day.isBefore(it.fromDate) && !day.isAfter(it.toDate) } }
        val sunday = monday.plusDays(DAYS_IN_WEEK - 1)
        val planned =
            jobs
                .filter { it.data.path(JobKind.PREPARER_ID).asText("") == member }
                .filter { job -> LocalDate.parse(job.data.path(DUE).asText()).let { !it.isBefore(monday) && !it.isAfter(sunday) } }
                .sumOf(::hoursLeft)
        val absence = hoursPerDay.multiply(BigDecimal.valueOf(absent.toLong()))
        val capacity = hoursPerDay.multiply(BigDecimal.valueOf(WORKDAYS)).subtract(absence)
        return CapacityLine(member, IsoWeeks.of(monday), capacity, planned, absence)
    }

    /** The job's budget not yet spent, never below zero (no budget: nothing planned). */
    private fun hoursLeft(job: StoredRecord): BigDecimal {
        val budget =
            job.data
                .path(BUDGET_HOURS)
                .takeIf { it.isNumber }
                ?.decimalValue() ?: return BigDecimal.ZERO
        val spent =
            job.data
                .path(SPENT_HOURS)
                .takeIf { it.isNumber }
                ?.decimalValue() ?: BigDecimal.ZERO
        return budget.subtract(spent).max(BigDecimal.ZERO)
    }

    private companion object {
        const val FROM = "from"
        const val TO = "to"
        const val DUE = "due"
        const val BUDGET_HOURS = "budgetHours"
        const val SPENT_HOURS = "spentHours"
        const val MAX_WEEKS = 26
        const val WORKDAYS = 5L
        const val DAYS_IN_WEEK = 7L
    }
}
