package bg.taxfiller.engine.rules

import java.time.LocalDate
import java.time.YearMonth

/**
 * One deadline of a tax year: [rule] for [period] (`2026-03`, `2026-Q1` or `2026`), falling due on [due]. [due] is the
 * statutory date; it is not moved off a weekend or public holiday (the pack holds no holiday calendar), so the real
 * deadline is never earlier, but may be later.
 */
data class DeadlineOccurrence(
    val rule: DeadlineRule,
    val period: String,
    val due: LocalDate,
)

/**
 * The correction window of a yearly return for [taxYear] (PV20): until [filingDeadline] a new full return replaces the
 * filed one; until [correctionLimit] one correction is allowed; after it only the NRA's procedure. Statutory dates, not
 * moved off weekends or holidays.
 */
data class CorrectionWindow(
    val correction: CorrectionRule,
    val period: String,
    val filingDeadline: LocalDate,
    val correctionLimit: LocalDate,
)

/** Expands the rules of a [DeadlinePack] into the deadlines of its tax year. No clock: the year is the pack's. */
object DeadlineCalendar {
    private const val MONTHS = 12
    private const val MONTHS_PER_QUARTER = 3

    /** Every deadline of the pack's year, in rule order and then period order. */
    fun occurrences(pack: DeadlinePack): List<DeadlineOccurrence> = pack.deadlines.flatMap { occurrencesOf(it, pack.taxYear) }

    /** The deadlines one rule makes in [taxYear]. */
    fun occurrencesOf(
        rule: DeadlineRule,
        taxYear: Int,
    ): List<DeadlineOccurrence> =
        when (rule.period) {
            DeadlinePack.MONTH ->
                (1..MONTHS).map { m -> occurrence(rule, "%d-%02d".format(taxYear, m), YearMonth.of(taxYear, m)) }
            DeadlinePack.QUARTER ->
                (rule.quarters ?: (1..DeadlinePack.QUARTERS).toList()).sorted().map { q ->
                    occurrence(rule, "$taxYear-Q$q", YearMonth.of(taxYear, q * MONTHS_PER_QUARTER))
                }
            else -> listOf(occurrence(rule, taxYear.toString(), YearMonth.of(taxYear, MONTHS)))
        }

    /** The due date of [rule] for a period whose last month is [lastMonth]. */
    fun dueFor(
        rule: DeadlineRule,
        lastMonth: YearMonth,
    ): LocalDate {
        val month = lastMonth.plusMonths(rule.due.monthsAfterPeriod.toLong())
        if (rule.due.day == DeadlinePack.LAST) return month.atEndOfMonth()
        return DeadlinePack.dateOf(rule) { month.atDay(rule.due.day.toInt()) }
    }

    /**
     * The date [due] makes counted from the end of [taxYear] (AF58 a document's `availableFrom`, AF60 the payment
     * discount's `until`): { monthsAfterPeriod: 1, day: 31 } of 2026 is 31 January 2027. Not moved off weekends. A date
     * that does not exist is a pack error naming [what].
     */
    fun afterYearEnd(
        due: DueRule,
        taxYear: Int,
        what: String,
    ): LocalDate {
        val month = YearMonth.of(taxYear, MONTHS).plusMonths(due.monthsAfterPeriod.toLong())
        if (due.day == DeadlinePack.LAST) return month.atEndOfMonth()
        val day = due.day.toInt()
        require(day in 1..month.lengthOfMonth()) { "$what: no such date ($month has no day $day)" }
        return month.atDay(day)
    }

    /** The correction windows of the pack's year, in file order. */
    fun correctionWindows(pack: DeadlinePack): List<CorrectionWindow> =
        pack.corrections.map { c -> correctionWindow(pack.deadlines.first { it.key == c.returnRule }, c, pack.taxYear) }

    /** The window of [correction] for the yearly return [rule] of [taxYear]. */
    fun correctionWindow(
        rule: DeadlineRule,
        correction: CorrectionRule,
        taxYear: Int,
    ): CorrectionWindow {
        val yearEnd = YearMonth.of(taxYear, MONTHS)
        val limitRule = rule.copy(due = correction.correctionDue)
        return CorrectionWindow(correction, taxYear.toString(), dueFor(rule, yearEnd), dueFor(limitRule, yearEnd))
    }

    private fun occurrence(
        rule: DeadlineRule,
        period: String,
        lastMonth: YearMonth,
    ) = DeadlineOccurrence(rule, period, dueFor(rule, lastMonth))
}
