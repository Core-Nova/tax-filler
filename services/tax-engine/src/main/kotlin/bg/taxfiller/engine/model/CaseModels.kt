package bg.taxfiller.engine.model

/** A confirmed document item from filing-service. Names and identifiers may be left out; they are never needed. */
data class CaseItem(
    val id: String,
    val docType: String,
    val source: String? = null,
    val fields: Map<String, String?> = emptyMap(),
)

/**
 * Everything one computation needs. [details] carries values the questionnaire does not collect
 * (number of children, amounts paid for reliefs, advance tax paid); filing-service fills it from
 * "Your details". Nothing in here is ever logged.
 */
data class CaseInput(
    val packVersion: String? = null,
    val answers: Map<String, Any?> = emptyMap(),
    val items: List<CaseItem> = emptyList(),
    val details: Map<String, String?> = emptyMap(),
)
