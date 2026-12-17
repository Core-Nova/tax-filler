package bg.taxfiller.filing.model

import bg.taxfiller.filing.TaxCase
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
 * identifiers. [packVersion] is the version the case is pinned to (CY05); null before the interview stamped one.
 */
data class EngineCaseInput(
    val answers: Map<String, Any?>,
    val items: List<EngineItem>,
    val details: Map<String, String>,
    val packVersion: String? = null,
)

/**
 * The jurisdiction tax-engine computes a case in (CY05): its paths are `/v1/{country}/{year}/...`. The country is the
 * deployment's (`taxfiller.filing.country`) until tax_case carries one (CY09).
 */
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
) {
    /** True when the result is a refund (`tax.result` below zero). */
    val isRefund: Boolean
        get() =
            result["tax"]
                ?.get("result")
                ?.asText()
                ?.toBigDecimalOrNull()
                ?.signum() == -1
}

/** One thing still needed: a question, a document or a detail. */
data class MissingEntry(
    val kind: String,
    val key: String,
    val reason: JsonNode,
    val refs: List<String>,
)

data class MissingResult(
    val case: TaxCase,
    val currency: String,
    val missing: List<MissingEntry>,
)
