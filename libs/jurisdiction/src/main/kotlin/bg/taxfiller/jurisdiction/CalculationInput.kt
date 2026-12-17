package bg.taxfiller.jurisdiction

import java.math.BigDecimal

/**
 * A confirmed document item of a case: its id, document type (a key of the pack's documents.yaml), where it came
 * from and its field values as text. Names and identifiers may be left out by the caller; a calculator never needs them.
 */
data class CaseDocumentItem(
    val id: String,
    val docType: String,
    val source: String? = null,
    val fields: Map<String, String?> = emptyMap(),
)

/**
 * Everything one calculation needs besides the pack: the effective answers by question key, the confirmed document
 * items and the details the questionnaire does not collect (keys of the pack's details schema). [packVersion] is the
 * version the case is pinned to; null means the newest open version. Nothing in here is ever logged.
 */
data class CalculationInput(
    val packVersion: String? = null,
    val answers: Map<String, Any?> = emptyMap(),
    val items: List<CaseDocumentItem> = emptyList(),
    val details: Map<String, String?> = emptyMap(),
)

/**
 * The few numbers of an anonymous quick estimate, by the names the pack defines for its estimate: decimal [amounts]
 * and whole-number [counts]. Nothing here identifies a person.
 */
data class EstimateRequest(
    val amounts: Map<String, BigDecimal> = emptyMap(),
    val counts: Map<String, Int> = emptyMap(),
)
