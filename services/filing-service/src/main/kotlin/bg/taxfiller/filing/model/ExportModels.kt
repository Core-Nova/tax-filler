package bg.taxfiller.filing.model

import bg.taxfiller.filing.TaxCase
import java.time.Instant
import java.util.UUID

/** One document's confirmed values in an export: the fields by key. */
data class DocumentExport(
    val documentId: UUID,
    val docType: String,
    val source: String,
    val at: Instant,
    val fields: Map<String, Any?>,
)

/** A case with everything stored for it, for the owner's data export. */
data class CaseExport(
    val case: TaxCase,
    val answers: Map<String, Any?>,
    /** Opened (decrypted) details, or null when none were saved. */
    val details: TaxpayerDetails?,
    val documents: List<DocumentExport>,
    val computation: StoredComputation?,
)
