package bg.taxfiller.filing.model

import java.time.Instant
import java.util.UUID

/**
 * V13: which answers and computation details of one pack are health data (special category, Art. 9 GDPR), as the pack
 * marks them (V35: `dataCategory: health` in `questions.yaml` and `details.yaml`), each with the values that say "none"
 * (`no`, `0`): those may be stored and used without the consent, so a person who refuses it can still finish the
 * interview [verify]. [documentTypes] are the document types of `documents.yaml` marked the same: papers that are health
 * data as a whole (a disability decision). The children's disability marks of "Your details" (forms 2005 and 2006) are health data in every
 * country and are not marked by packs.
 */
data class HealthDataKeys(
    /** The health questions by key, each with its none values. */
    val answers: Map<String, Set<String>> = emptyMap(),
    /** The health computation details (keys of `details`) by key, each with its none values. */
    val details: Map<String, Set<String>> = emptyMap(),
    /** The document types that are health data as a whole (keys of the pack's `documents`). */
    val documentTypes: Set<String> = emptySet(),
) {
    /** The keys of the health questions. */
    val answerKeys: Set<String> get() = answers.keys

    /** Whether storing [value] as the answer to [key] stores health data. */
    fun isHealthAnswer(
        key: String,
        value: Any?,
    ): Boolean = answers[key]?.let { !isNone(value, it) } ?: false

    /** Whether [value] of the computation detail [key] is health data (a none value such as `0` is not). */
    fun isHealthDetail(
        key: String,
        value: Any?,
    ): Boolean = details[key]?.let { !isNone(value, it) } ?: false

    /** Whether [details] hold health data: a child marked disabled or with a decision, or a health detail that is not none. */
    fun holdsHealthData(details: TaxpayerDetails): Boolean =
        details.children.any { it.disabled || it.disabilityDecision != null } ||
            details.details.any { (k, v) -> isHealthDetail(k, v) }

    /** [details] without any health data: the children's marks cleared and the health details left out. */
    fun withoutHealthData(details: TaxpayerDetails): TaxpayerDetails =
        details.copy(
            children = details.children.map { it.copy(disabled = false, disabilityDecision = null) },
            details = details.details.filterNot { (k, v) -> isHealthDetail(k, v) },
        )

    private fun isNone(
        value: Any?,
        none: Set<String>,
    ): Boolean = value == null || value.toString().trim() in none
}

/** The health-data keys of a jurisdiction's current pack; a jurisdiction without a pack here has none. */
fun interface HealthDataCatalogue {
    fun of(jurisdiction: EngineJurisdiction): HealthDataKeys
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
