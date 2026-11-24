package bg.taxfiller.filing.dto

import java.util.UUID

/** The values stored for one document, for the person to edit them. Identifiers are included: the owner typed them. */
data class DocumentValuesResponse(
    val documentId: UUID,
    val docType: String,
    /** `SCANNED` (confirmed from a scan) or `TYPED`. */
    val source: String,
    val values: Map<String, Any?>,
)
