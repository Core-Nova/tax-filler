package bg.taxfiller.engine.rules

import bg.taxfiller.jurisdiction.LocalText
import java.time.LocalDate

/**
 * One date of an obligation: the statutory [due] and the working day it ends on. [optional]: a discount or another
 * possibility, not a duty. [period] is null for a term that starts from an event.
 */
data class ObligationDate(
    val rule: String,
    val title: LocalText,
    val period: String?,
    val due: LocalDate,
    val effective: LocalDate,
    val optional: Boolean,
    val penalty: String?,
    val verify: Boolean,
)

/** The dates of obligations for the answers of one person, from the pack's [deadlines] and [holidays]. No clock. */
class ObligationDates(
    private val deadlines: DeadlinePack,
    private val holidays: HolidayCalendar?,
    private val answers: ProfileAnswers,
) {
    /** Every date of [o] in the tax year, in order; empty when it has none or its date question is not answered. */
    fun of(o: PersonObligation): List<ObligationDate> =
        when {
            o.event != null -> listOfNotNull(eventDate(o.event))
            o.correctionOf != null -> listOf(correctionDate(o.correctionOf))
            else -> periodDates(o)
        }

    private fun periodDates(o: PersonObligation): List<ObligationDate> {
        val from = o.from?.let(answers.dates::get)
        val until = o.until?.let(answers.dates::get)
        return o.deadlines
            .flatMap { DeadlineCalendar.occurrencesOf(requireNotNull(deadlines.deadline(it)), deadlines.taxYear) }
            // a period that ended before the start, one that began after the end, and a date before the start are not theirs
            .filter { from == null || (!it.periodEnd.isBefore(from) && !it.due.isBefore(from)) }
            .filter { until == null || !startOf(it).isAfter(until) }
            .map { dated(it) }
            .sortedWith(compareBy({ it.effective }, { it.rule }))
    }

    private fun startOf(o: DeadlineOccurrence): LocalDate =
        when (o.rule.period) {
            DeadlinePack.MONTH -> o.periodEnd.withDayOfMonth(1)
            DeadlinePack.QUARTER -> o.periodEnd.withDayOfMonth(1).minusMonths(2)
            else -> o.periodEnd.withDayOfYear(1)
        }

    private fun dated(o: DeadlineOccurrence): ObligationDate =
        ObligationDate(
            rule = o.rule.key,
            title = o.rule.title,
            period = o.period,
            due = o.due,
            effective = DeadlineCalendar.effective(o.due, o.rule.moves, holidays),
            optional = o.rule.optional,
            penalty = o.rule.penalty,
            verify = o.rule.verify,
        )

    private fun eventDate(event: ObligationEvent): ObligationDate? {
        val date = answers.dates[event.date] ?: return null
        val rule = requireNotNull(deadlines.event(event.rule))
        val end = DeadlineCalendar.termEnd(rule, date, holidays)
        return ObligationDate(rule.key, rule.title, null, end.statutory, end.effective, false, rule.penalty, rule.verify)
    }

    private fun correctionDate(returnRule: String): ObligationDate {
        val window = DeadlineCalendar.correctionWindows(deadlines).first { it.correction.returnRule == returnRule }
        val rule = requireNotNull(deadlines.deadline(returnRule))
        return ObligationDate(
            rule = returnRule,
            title = rule.title,
            period = window.period,
            due = window.correctionLimit,
            effective = DeadlineCalendar.effective(window.correctionLimit, true, holidays),
            optional = false,
            penalty = null,
            verify = window.correction.verify,
        )
    }
}
