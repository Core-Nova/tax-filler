package bg.taxfiller.engine.rules

import bg.taxfiller.jurisdiction.LocalText
import java.math.BigDecimal
import java.time.LocalDate

/**
 * When a deadline falls: [day] (a day of the month as text, or `last`) of the month [monthsAfterPeriod] whole months
 * after the month its period ends in (0: the same month). Monthly VAT for March with 1 and 14 is 14 April; the year 2026
 * with 4 and 30 is 30 April 2027. [from] `year_before` (yearly rules only) counts from the end of the year before the tax
 * year: 4 and 15 of 2026 is then 15 April 2026. The statutory date; [HolidayCalendar] moves it off a day off.
 */
data class DueRule(
    val monthsAfterPeriod: Int,
    val day: String,
    val from: String? = null,
)

/** What a condition may ask about an entity (`facts`, a closed list): [type] is `boolean`, `money` or `entity_kind`. */
data class Fact(
    val key: String,
    val type: String,
    val title: LocalText,
    /** The answer belongs to one month or quarter, not to the whole year. */
    val perPeriod: Boolean = false,
)

/** One comparison with a [Fact]: `net_sales gt 130000.00`. [op] is one of [DeadlinePack.OPS]. */
data class FactCondition(
    val fact: String,
    val op: String,
    val value: String,
)

/**
 * One filing obligation of a tax year (`deadlines` in `deadlines.yaml`). [period] is `month`, `quarter` or `year`;
 * [months] and [quarters] narrow it (advance tax has no Q4). The date comes from [due] or from [dates], one fixed date per
 * period. [conditions] must all hold for the deadline to exist; [optional] is a possibility, not a duty; [once] comes once,
 * not every year; [moves] false never moves off a day off; [duringPeriod] allows a date before the period ends; [people]
 * needs no service of a firm. [penalty] names an entry of `penalties`. [verify]: not checked against the primary source.
 */
data class DeadlineRule(
    val key: String,
    val title: LocalText,
    val period: String,
    val months: List<Int>? = null,
    val quarters: List<Int>? = null,
    val due: DueRule = DeadlinePack.NO_DUE,
    val dates: List<String>? = null,
    val legalRef: String,
    val penalty: String? = null,
    val conditions: List<FactCondition> = emptyList(),
    val once: Boolean = false,
    val optional: Boolean = false,
    val moves: Boolean = true,
    val duringPeriod: Boolean = false,
    val people: Boolean = false,
    val verify: Boolean = true,
)

/**
 * How long after an event its term ends: exactly one of [days] (calendar), [workingDays], [months] (counted after the
 * day of the event, or [before] it), [due] (counted from the month of the event) or [given] (the entered date is itself
 * the last day, printed in a letter).
 */
data class EventTerm(
    val days: Int? = null,
    val workingDays: Int? = null,
    val months: Int? = null,
    val due: DueRule? = null,
    val given: Boolean = false,
    val before: Boolean = false,
)

/** A term that starts from an event whose date somebody enters (`events`): [event] says which date that is. */
data class EventRule(
    val key: String,
    val title: LocalText,
    val event: LocalText,
    val term: EventTerm,
    val legalRef: String,
    val penalty: String? = null,
    val moves: Boolean = true,
    val people: Boolean = false,
    val verify: Boolean = true,
)

/** Extra conditions of one [deadline] when it comes from the service they stand under. */
data class ServiceConditions(
    val deadline: String,
    val conditions: List<FactCondition>,
)

/** Which deadlines and events a service of the firm's catalogue ([serviceKey]) brings, for which entity kinds. */
data class Obligation(
    val serviceKey: String,
    val entityKinds: List<String>,
    val deadlines: List<String> = emptyList(),
    val events: List<String> = emptyList(),
    val conditions: List<ServiceConditions> = emptyList(),
)

/**
 * How long a filed return may be corrected (PV20, `corrections` in `deadlines.yaml`): [returnRule] names the yearly
 * deadline of the return (until then a new full return replaces the filed one); [correctionDue] is the last day of the
 * one correction allowed after it; later only the NRA's own correction procedure is left. [verify]: not checked against
 * the primary source.
 */
data class CorrectionRule(
    val returnRule: String,
    val correctionDue: DueRule,
    val legalRef: String,
    val verify: Boolean = true,
)

/** Amounts of a fine as the skills give them in another currency, before conversion. */
data class ConvertedFrom(
    val currency: String,
    val min: BigDecimal? = null,
    val max: BigDecimal? = null,
    val repeatMin: BigDecimal? = null,
    val repeatMax: BigDecimal? = null,
)

/**
 * The amounts of a fine for a breach from [validFrom] to [validTo] (ISO dates, both inclusive, open when null), for the
 * [entityKinds] (null: every kind) and the person [who] pays it (null: the entity). An amount nobody gives stays null.
 */
data class PenaltyAmount(
    val validFrom: String? = null,
    val validTo: String? = null,
    val entityKinds: List<String>? = null,
    val who: LocalText? = null,
    val min: BigDecimal? = null,
    val max: BigDecimal? = null,
    val repeatMin: BigDecimal? = null,
    val repeatMax: BigDecimal? = null,
    val convertedFrom: ConvertedFrom? = null,
    val verify: Boolean = true,
) {
    /** Whether a breach on [day] is fined by this row. */
    fun covers(day: LocalDate): Boolean {
        val from = validFrom?.let(LocalDate::parse)
        val to = validTo?.let(LocalDate::parse)
        return (from == null || !day.isBefore(from)) && (to == null || !day.isAfter(to))
    }
}

/**
 * A fine in the pack currency; an amount the law or the skills do not give stays null, never invented. Either one range
 * ([min], [max], [repeatMax]) or [amounts] apart by date and payer.
 */
data class PenaltyRange(
    val key: String,
    val legalRef: String,
    val min: BigDecimal? = null,
    val max: BigDecimal? = null,
    val repeatMax: BigDecimal? = null,
    val convertedFrom: ConvertedFrom? = null,
    val interest: String? = null,
    val note: LocalText? = null,
    val amounts: List<PenaltyAmount> = emptyList(),
    val verify: Boolean = true,
) {
    /**
     * The amounts an entity of [kind] itself pays for a breach on [day], or null when none is known for that day (never
     * the amount of another year).
     */
    fun amountOn(
        day: LocalDate,
        kind: String,
    ): PenaltyAmount? {
        if (amounts.isEmpty()) return PenaltyAmount(min = min, max = max, repeatMax = repeatMax, verify = verify).takeIf { max != null }
        return amounts.firstOrNull { it.who == null && it.covers(day) && it.entityKinds?.contains(kind) != false }
    }

    /**
     * One range for a breach on [day], for readers that know no payer: this fine itself, or the widest range of the
     * entity's own [amounts] in force that day (or, when none is, of the later ones).
     */
    fun rangeOn(day: LocalDate): PenaltyRange {
        if (amounts.isEmpty()) return this
        val own = amounts.filter { it.who == null }.ifEmpty { amounts }
        val rows = own.filter { it.covers(day) }.ifEmpty { own.filter { it.validFrom != null && LocalDate.parse(it.validFrom) > day } }
        return copy(
            min = rows.mapNotNull { it.min }.minOrNull(),
            max = rows.mapNotNull { it.max }.maxOrNull(),
            repeatMax = rows.mapNotNull { it.repeatMax }.maxOrNull(),
            convertedFrom = rows.singleOrNull()?.convertedFrom,
        )
    }
}
