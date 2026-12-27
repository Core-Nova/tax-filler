package bg.taxfiller.engine.rules

import java.time.LocalDate
import java.time.YearMonth

/**
 * One deadline of a tax year: [rule] for [period] (`2026-03`, `2026-Q1` or `2026`, ending on [periodEnd]), falling due on
 * [due], the statutory date. [DeadlineCalendar.effective] moves it off a day off.
 */
data class DeadlineOccurrence(
    val rule: DeadlineRule,
    val period: String,
    val due: LocalDate,
    val periodEnd: LocalDate,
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

/** The end of a term: the [statutory] date and the [effective] one after days off; without a calendar they are the same. */
data class TermEnd(
    val statutory: LocalDate,
    val effective: LocalDate,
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
        periodsOf(rule, taxYear).mapIndexed { index, (period, lastMonth) ->
            val fixed = rule.dates?.get(index)
            val due = if (fixed != null) DeadlinePack.dateOf(rule) { fixedDate(fixed, taxYear) } else dueFor(rule, lastMonth)
            DeadlineOccurrence(rule, period, due, lastMonth.atEndOfMonth())
        }

    /** The periods of [taxYear] a rule has, in order, each with its last month. */
    fun periodsOf(
        rule: DeadlineRule,
        taxYear: Int,
    ): List<Pair<String, YearMonth>> =
        when (rule.period) {
            DeadlinePack.MONTH ->
                (rule.months ?: (1..MONTHS).toList()).sorted().map { m -> "%d-%02d".format(taxYear, m) to YearMonth.of(taxYear, m) }
            DeadlinePack.QUARTER ->
                (rule.quarters ?: (1..DeadlinePack.QUARTERS).toList()).sorted().map { q ->
                    "$taxYear-Q$q" to YearMonth.of(taxYear, q * MONTHS_PER_QUARTER)
                }
            else -> listOf(taxYear.toString() to YearMonth.of(taxYear, MONTHS))
        }

    /** The due date of [rule] for a period whose last month is [lastMonth] (its `due`, not its fixed dates). */
    fun dueFor(
        rule: DeadlineRule,
        lastMonth: YearMonth,
    ): LocalDate {
        val start = if (rule.due.from == DeadlinePack.YEAR_BEFORE) lastMonth.minusMonths(MONTHS.toLong()) else lastMonth
        val month = start.plusMonths(rule.due.monthsAfterPeriod.toLong())
        if (rule.due.day == DeadlinePack.LAST) return month.atEndOfMonth()
        return DeadlinePack.dateOf(rule) { month.atDay(rule.due.day.toInt()) }
    }

    /** The day [due] really ends on: the next working day of [holidays], unless [moves] is false or there is no calendar. */
    fun effective(
        due: LocalDate,
        moves: Boolean,
        holidays: HolidayCalendar?,
    ): LocalDate = if (moves && holidays != null) holidays.nextWorkingDay(due) else due

    /**
     * The end of the term of [rule] for an event on [date]. The day of the event is not counted. A term counted back
     * from the event never moves: moved forward it would be too late.
     */
    fun termEnd(
        rule: EventRule,
        date: LocalDate,
        holidays: HolidayCalendar?,
    ): TermEnd {
        val term = rule.term
        val sign = if (term.before) -1L else 1L
        val statutory =
            when {
                term.given -> date
                term.days != null -> date.plusDays(sign * term.days)
                term.months != null -> date.plusMonths(sign * term.months)
                term.workingDays != null ->
                    requireNotNull(holidays) { "event ${rule.key} counts working days: the pack needs ${HolidayCalendar.FILE}" }
                        .plusWorkingDays(date, term.workingDays)
                else -> afterMonth(requireNotNull(term.due), YearMonth.from(date), "event ${rule.key}")
            }
        return TermEnd(statutory, effective(statutory, rule.moves && !term.before, holidays))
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
    ): LocalDate = afterMonth(due, YearMonth.of(taxYear, MONTHS), what)

    private fun afterMonth(
        due: DueRule,
        from: YearMonth,
        what: String,
    ): LocalDate {
        val month = from.plusMonths(due.monthsAfterPeriod.toLong())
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
        val limitRule = rule.copy(due = correction.correctionDue, dates = null)
        val filing = occurrencesOf(rule, taxYear).single().due
        return CorrectionWindow(correction, taxYear.toString(), filing, dueFor(limitRule, yearEnd))
    }

    /** `MM-DD` in [taxYear], or a whole ISO date as it is. */
    private fun fixedDate(
        text: String,
        taxYear: Int,
    ): LocalDate = LocalDate.parse(if (text.length == DeadlinePack.MONTH_DAY_LENGTH) "$taxYear-$text" else text)
}
