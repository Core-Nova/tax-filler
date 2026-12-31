package bg.taxfiller.filing.model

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
    /** V49: every change of the case, oldest first, values opened. */
    val history: List<CaseHistoryEvent> = emptyList(),
    /** V49: what an accountant asked for, newest first. */
    val documentRequests: List<DocumentRequest> = emptyList(),
)
