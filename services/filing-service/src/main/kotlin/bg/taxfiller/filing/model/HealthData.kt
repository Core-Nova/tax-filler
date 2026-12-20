package bg.taxfiller.filing.model

import java.time.Instant
import java.util.UUID

/**
 * V13: which answers and computation details of one country are health data (special category, Art. 9 GDPR), from
 * `taxfiller.filing.health-data.countries.<CC>` until the rule packs mark their questions themselves. [freeValues] are
 * answers that say "none" (`no`, `0`): they may be stored and used without the consent, so a person who refuses it can
 * still finish the interview [verify]. The children's disability marks of "Your details" (forms 2005 and 2006) are
 * health data in every country.
 */
data class HealthDataKeys(
    val answers: Set<String> = emptySet(),
    val details: Set<String> = emptySet(),
    val freeValues: Set<String> = emptySet(),
) {
    /** Whether storing [value] as the answer to [key] stores health data. */
    fun isHealthAnswer(
        key: String,
        value: Any?,
    ): Boolean = key in answers && !isFree(value)

    /** Whether [value] of the computation detail [key] is health data (a free value such as `0` is not). */
    fun isHealthDetail(
        key: String,
        value: Any?,
    ): Boolean = key in details && !isFree(value)

    /** Whether [details] hold health data: a child marked disabled or with a decision, or a health detail that is not free. */
    fun holdsHealthData(details: TaxpayerDetails): Boolean =
        details.children.any { it.disabled || it.disabilityDecision != null } ||
            details.details.any { (k, v) -> isHealthDetail(k, v) }

    /** [details] without any health data: the children's marks cleared and the health details left out. */
    fun withoutHealthData(details: TaxpayerDetails): TaxpayerDetails =
        details.copy(
            children = details.children.map { it.copy(disabled = false, disabilityDecision = null) },
            details = details.details.filterNot { (k, v) -> isHealthDetail(k, v) },
        )

    private fun isFree(value: Any?): Boolean = value == null || value.toString().trim() in freeValues
}

/** The health-data keys per country (ISO 3166-1 alpha-2); a country without an entry has none. */
fun interface HealthDataCatalogue {
    fun of(country: String): HealthDataKeys
}

/** V13: one `health_data` decision of an account, as identity-service announced it (`user.consent_decided`). */
data class HealthConsent(
    val taxpayerId: UUID,
    val decision: String,
    val version: String,
    val decidedAt: Instant,
) {
    val given: Boolean get() = decision == GIVEN

    companion object {
        /** The consent purpose of identity-service this service follows. */
        const val PURPOSE = "health_data"
        const val GIVEN = "given"
        const val WITHDRAWN = "withdrawn"
    }
}

/**
 * V13: the rule that disability answers and details are used and accepted only with the taxpayer's `health_data` consent
 * (behind [FeatureFlags.HEALTH_DATA_CONSENT]). The interview, "Your details" and the engine input go through it.
 */
interface HealthDataGate {
    /** Refuses (403 `health_consent_required`) storing [value] as the answer to [key] when it is health data without consent. */
    fun checkAnswer(
        case: TaxCase,
        key: String,
        value: Any?,
    )

    /** Refuses (403 `health_consent_required`) storing [details] that hold health data without consent. */
    fun checkDetails(
        case: TaxCase,
        details: TaxpayerDetails,
    )

    /** [input] as the engine may see it: without the health answers and details when the case may not use them. */
    fun forEngine(
        case: TaxCase,
        input: EngineCaseInput,
    ): EngineCaseInput
}
