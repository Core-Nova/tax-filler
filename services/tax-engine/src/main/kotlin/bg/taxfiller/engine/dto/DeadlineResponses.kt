package bg.taxfiller.engine.dto

import bg.taxfiller.engine.model.MoneySerializer
import bg.taxfiller.jurisdiction.LocalText
import com.fasterxml.jackson.databind.annotation.JsonSerialize
import java.math.BigDecimal
import java.time.LocalDate

/**
 * One deadline of the year (AX11): what work-service reads as `{ruleKey, serviceKeys, period, due}`, plus the rest
 * of the rule. [due] is the statutory date, not moved off weekends or holidays; [verify] true = not checked against
 * the primary source.
 */
data class DeadlineItem(
    val ruleKey: String,
    val title: LocalText,
    val serviceKeys: List<String>,
    val entityKinds: List<String>,
    val period: String,
    val due: LocalDate,
    val legalRef: String,
    val penalty: String?,
    val verify: Boolean,
)

/** Which deadlines a catalogue service brings, for which entity kinds. */
data class ObligationItem(
    val serviceKey: String,
    val entityKinds: List<String>,
    val deadlines: List<String>,
)

/** Amounts of a fine as given in another currency, before conversion. */
data class ConvertedAmounts(
    val currency: String,
    @get:JsonSerialize(using = MoneySerializer::class) val min: BigDecimal?,
    @get:JsonSerialize(using = MoneySerializer::class) val max: BigDecimal?,
    @get:JsonSerialize(using = MoneySerializer::class) val repeatMax: BigDecimal?,
)

/** A fine range; an amount that is not known is null, never invented. */
data class PenaltyItem(
    val key: String,
    val legalRef: String,
    @get:JsonSerialize(using = MoneySerializer::class) val min: BigDecimal?,
    @get:JsonSerialize(using = MoneySerializer::class) val max: BigDecimal?,
    @get:JsonSerialize(using = MoneySerializer::class) val repeatMax: BigDecimal?,
    val convertedFrom: ConvertedAmounts?,
    val interest: String? = null,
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
 * per period. [nonWorkingDaysApplied] is false: dates are not moved off weekends or holidays.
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
)
