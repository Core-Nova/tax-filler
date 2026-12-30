package bg.taxfiller.filing.model

import com.fasterxml.jackson.databind.JsonNode
import java.time.Instant
import java.util.UUID

/** One confirmed document for tax-engine: its type, where it came from (`SCANNED` or `TYPED`) and its fields as text. */
data class EngineItem(
    val id: String,
    val docType: String,
    val source: String,
    val fields: Map<String, String?>,
)

/**
 * The body of tax-engine's compute and missing calls (contracts/computation/README.md `CaseInput`). No names or
 * identifiers. [packVersion] is the version the case is pinned to (CY09: set when the case was opened; for an older case
 * the version the engine last served it, null before the interview stamped one).
 */
data class EngineCaseInput(
    val answers: Map<String, Any?>,
    val items: List<EngineItem>,
    val details: Map<String, String>,
    val packVersion: String? = null,
)

/** The jurisdiction tax-engine computes a case in (CY05): its paths are `/v1/{country}/{year}/...`; the case's country (CY09). */
data class EngineJurisdiction(
    val country: String,
    val taxYear: Int,
)

/** The engine's result for one version of one case. [result] is the engine's `Computation` unchanged. */
data class StoredComputation(
    val caseId: UUID,
    val caseVersion: Int,
    val rulePackVersion: String,
    /** SHA-256 of the pack files that produced it (PV17); null for results stored before the column existed. */
    val rulePackChecksum: String?,
    val computedAt: Instant,
    val result: JsonNode,
    /** The version the case is pinned to (CY09), filled by the service for the response; not stored with the result. */
    val pinnedPackVersion: String? = null,
) {
    /**
     * `pack_version_not_served` when the result was produced by another pack version than the case's pin: tax-engine
     * serves only its image's version of a year until pinned versions can be loaded (CY08). Null otherwise.
     */
    val packNotice: String?
        get() = if (pinnedPackVersion != null && pinnedPackVersion != rulePackVersion) PACK_VERSION_NOT_SERVED else null

    /** True when the result is a refund (`tax.result` below zero). */
    val isRefund: Boolean
        get() =
            result["tax"]
                ?.get("result")
                ?.asText()
                ?.toBigDecimalOrNull()
                ?.signum() == -1

    companion object {
        const val PACK_VERSION_NOT_SERVED = "pack_version_not_served"
    }
}

/** One thing still needed: a question, a document or a detail. */
data class MissingEntry(
    val kind: String,
    val key: String,
    val reason: JsonNode,
    val refs: List<String>,
) {
    /** The code of a stored detail to correct; null for something that is simply not there yet. */
    val problemCode: String? get() = refs.firstOrNull { it.startsWith(PROBLEM_REF) }?.removePrefix(PROBLEM_REF)

    companion object {
        const val PROBLEM_REF = "problem:"
    }
}

data class MissingResult(
    val case: TaxCase,
    val currency: String,
    val missing: List<MissingEntry>,
)
