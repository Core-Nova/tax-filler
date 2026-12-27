package bg.taxfiller.engine.dto

import bg.taxfiller.engine.model.MoneySerializer
import bg.taxfiller.jurisdiction.LocalText
import com.fasterxml.jackson.databind.annotation.JsonSerialize
import java.math.BigDecimal
import java.time.LocalDate

/**
 * One deadline of the year (AX11): what work-service reads as `{ruleKey, serviceKeys, period, due}`, plus the rest
 * of the rule. [due] is the statutory date; [effectiveDue] the day it really ends on after days off (TX02), null when the
 * pack has no holiday calendar. [conditions] must all hold for the entity to have it. [verify] true = not checked against
 * the primary source.
 */
data class DeadlineItem(
    val ruleKey: String,
    val title: LocalText,
    val serviceKeys: List<String>,
    val entityKinds: List<String>,
    val period: String,
    val due: LocalDate,
    val effectiveDue: LocalDate?,
    val moves: Boolean,
    val once: Boolean,
    val optional: Boolean,
    val conditions: List<ConditionItem>,
    val legalRef: String,
    val penalty: String?,
    val verify: Boolean,
)

/** One comparison with a fact of [DeadlinesResponse.facts]. */
data class ConditionItem(
    val fact: String,
    val op: String,
    val value: String,
)

/** A fact conditions may ask about an entity: the closed list of the pack. */
data class FactItem(
    val key: String,
    val type: String,
    val title: LocalText,
    val perPeriod: Boolean,
)

/** Extra conditions of one deadline when it comes from the service they stand under. */
data class ServiceConditionItem(
    val deadline: String,
    val conditions: List<ConditionItem>,
)

/** Which deadlines and event terms a catalogue service brings, for which entity kinds. */
data class ObligationItem(
    val serviceKey: String,
    val entityKinds: List<String>,
    val deadlines: List<String>,
    val events: List<String>,
    val conditions: List<ServiceConditionItem>,
)

/** How a term is counted from its event; exactly one of the counts, [dueInMonths] with [dueDay], or [given]. */
data class EventTermItem(
    val days: Int?,
    val workingDays: Int?,
    val months: Int?,
    val dueInMonths: Int?,
    val dueDay: String?,
    val given: Boolean,
    val before: Boolean,
)

/** A term that starts from an event whose date somebody enters (TX02). */
data class EventItem(
    val ruleKey: String,
    val title: LocalText,
    val event: LocalText,
    val serviceKeys: List<String>,
    val term: EventTermItem,
    val moves: Boolean,
    val legalRef: String,
    val penalty: String?,
    val verify: Boolean,
)

/** Answer of `GET /v1/{country}/{year}/deadlines/events/{ruleKey}`: the statutory and the effective last day. */
data class EventTermResponse(
    val ruleKey: String,
    val eventDate: LocalDate,
    val due: LocalDate,
    val effectiveDue: LocalDate?,
    val legalRef: String,
    val penalty: String?,
    val verify: Boolean,
)

/** Amounts of a fine as given in another currency, before conversion. */
data class ConvertedAmounts(
    val currency: String,
    @get:JsonSerialize(using = MoneySerializer::class) val min: BigDecimal?,
    @get:JsonSerialize(using = MoneySerializer::class) val max: BigDecimal?,
    @get:JsonSerialize(using = MoneySerializer::class) val repeatMin: BigDecimal?,
    @get:JsonSerialize(using = MoneySerializer::class) val repeatMax: BigDecimal?,
)

/** The amounts of a fine for a breach between two dates (null: open), for some entity kinds and one payer (null: the entity). */
data class PenaltyAmountItem(
    val validFrom: LocalDate?,
    val validTo: LocalDate?,
    val entityKinds: List<String>?,
    val who: LocalText?,
    @get:JsonSerialize(using = MoneySerializer::class) val min: BigDecimal?,
    @get:JsonSerialize(using = MoneySerializer::class) val max: BigDecimal?,
    @get:JsonSerialize(using = MoneySerializer::class) val repeatMin: BigDecimal?,
    @get:JsonSerialize(using = MoneySerializer::class) val repeatMax: BigDecimal?,
    val convertedFrom: ConvertedAmounts?,
    val verify: Boolean,
)

/**
 * A fine range; an amount that is not known is null, never invented. [min] to [repeatMax] are one range on the last day
 * of the tax year, for readers that know no payer; [amounts] has the ranges apart by date and payer (TX02).
 */
data class PenaltyItem(
    val key: String,
    val legalRef: String,
    @get:JsonSerialize(using = MoneySerializer::class) val min: BigDecimal?,
    @get:JsonSerialize(using = MoneySerializer::class) val max: BigDecimal?,
    @get:JsonSerialize(using = MoneySerializer::class) val repeatMax: BigDecimal?,
    val convertedFrom: ConvertedAmounts?,
    val interest: String? = null,
    val note: LocalText? = null,
    val amounts: List<PenaltyAmountItem> = emptyList(),
    val verify: Boolean,
)

/**
 * How long a filed return of the year may be corrected (PV20): until [filingDeadline] a new full return replaces it;
 * until [correctionLimit] one correction is allowed; after that only the NRA's correction procedure. Statutory dates.
 */
data class CorrectionItem(
    val returnRule: String,
    val period: String,
    val filingDeadline: LocalDate,
    val correctionLimit: LocalDate,
    val legalRef: String,
    val verify: Boolean,
)

/**
 * Answer of `GET /v1/{year}/deadlines`: the `deadlines.yaml` of the year's rule pack, its deadlines expanded into one
 * per period. [nonWorkingDaysApplied] is false: `due` is never moved off weekends or holidays; the moved date is
 * `effectiveDue`, by the pack's [holidays].
 */
data class DeadlinesResponse(
    val taxYear: Int,
    val currency: String,
    val packVersion: String,
    val packChecksum: String,
    val nonWorkingDaysApplied: Boolean,
    val deadlines: List<DeadlineItem>,
    val obligations: List<ObligationItem>,
    val penalties: List<PenaltyItem>,
    val corrections: List<CorrectionItem> = emptyList(),
    val events: List<EventItem> = emptyList(),
    val facts: List<FactItem> = emptyList(),
    val holidays: HolidayCalendarItem? = null,
)

/** The working-day calendar `effectiveDue` is made with: the article of the holidays and the one that moves a term. */
data class HolidayCalendarItem(
    val legalRef: String,
    val shiftRef: String,
    val verify: Boolean,
)
