package bg.taxfiller.engine.rules

import bg.taxfiller.engine.model.RuleDueDate

/** The dates of a year's `deadlines.yaml` for the calculators that name them (TX13, TX23): one date is written in one place. */
class DueDates(
    private val deadlines: DeadlinePack,
    private val holidays: HolidayCalendar?,
) {
    /** Every date of rule [ruleKey] in the pack's year, by period; empty when the pack has no such rule. */
    fun of(ruleKey: String): List<RuleDueDate> =
        deadlines.deadlines
            .filter { it.key == ruleKey }
            .flatMap { DeadlineCalendar.occurrencesOf(it, deadlines.taxYear) }
            .map { o ->
                val effective = holidays?.let { DeadlineCalendar.effective(o.due, o.rule.moves, it) }
                RuleDueDate(o.rule.key, o.rule.title, o.period, o.due, effective, o.rule.legalRef)
            }

    fun of(
        ruleKey: String,
        period: String,
    ): RuleDueDate? = of(ruleKey).firstOrNull { it.period == period }
}
