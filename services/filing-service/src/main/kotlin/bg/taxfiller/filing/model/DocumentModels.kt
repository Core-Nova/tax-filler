package bg.taxfiller.filing.model

import bg.taxfiller.security.Principal
import com.fasterxml.jackson.databind.JsonNode
import java.time.Instant
import java.util.UUID

/** What the scanner proposed for one document of a case, waiting for the user (or confirmed, failed, discarded). */
data class Proposal(
    val documentId: UUID,
    val caseId: UUID,
    val docType: String?,
    /** The scanner's fields: key, type, value, confidence, page, bbox. */
    val fields: JsonNode,
    val reason: String?,
    val receivedAt: Instant,
    val status: String,
    /** e.g. `[{"code":"year_mismatch","documentYear":2025,"caseYear":2026}]`; empty when nothing is odd. */
    val warnings: JsonNode,
    /** The document type the person put this document under (TX21), whatever the scanner read; null until they decide. */
    val placedType: String? = null,
) {
    /** The person put the document under another type than the one read: the values read are not values of that type. */
    val keptElsewhere: Boolean get() = placedType != null && placedType != docType
}

/** Where the person put a document (TX21): [docType] is their choice, [readType] what the scanner read (null: nothing). */
data class DocumentPlacement(
    val documentId: UUID,
    val docType: String,
    val readType: String?,
)

/** One stored value of a confirmed or typed document. */
data class Item(
    val documentId: UUID,
    val docType: String,
    val key: String,
    val value: Any?,
    val source: String,
)

/** A document that has stored values: its type, source (document id or `typed`) and when the values were stored. */
data class StoredDocument(
    val documentId: UUID,
    val docType: String,
    val source: String,
    val at: Instant,
)

/** The values of one document to store in a case; [source] is the document id or `typed`. */
data class DocumentValues(
    val documentId: UUID,
    val docType: String,
    val source: String,
    val values: Map<String, Any>,
)

/** A scan result to keep as a pending proposal of a case. */
data class ScannedDocument(
    val documentId: UUID,
    val caseId: UUID,
    val docType: String,
    val fields: JsonNode,
    val templateSetVersion: String?,
    /** When the scanner's result reached the message bus; null: now. A result older than the stored one is dropped. */
    val readAt: Instant? = null,
)

/** How many fields a confirmed proposal held and how many of them the user changed. Counts only. */
data class FieldCounts(
    val total: Int,
    val corrected: Int,
)

/** A value the user typed or confirmed is not acceptable; [code] is the stable error code. */
class InvalidFieldValue(
    val code: String,
) : RuntimeException(code)

/** A proposal with its type's field definitions from the engine (null when the engine does not know the type). */
data class ProposalView(
    val proposal: Proposal,
    val fieldDefinitions: JsonNode?,
)

/** What a confirm or a typed entry stored: the case after the write and the document's values. */
data class StoredEntry(
    val case: TaxCase,
    val document: DocumentValues,
)

/** Who writes to a case and how: the caller, their bearer token (for tax-engine) and the `If-Match` header, if any. */
data class WriteContext(
    val principal: Principal,
    val bearerToken: String,
    val ifMatch: String?,
)

/** A proposal a bulk confirmation left as it was: [code] says why, [field] names the field when one value was refused. */
data class BulkRefusal(
    val documentId: UUID,
    val code: String,
    val field: String?,
)

/**
 * What a bulk confirmation (K19) did: [confirmed] now, [alreadyConfirmed] before, [waiting] has no proposal yet (its
 * `document.extracted` has not arrived), [refused] stays pending for the person to check one by one.
 */
data class BulkConfirmation(
    val case: TaxCase,
    val confirmed: List<UUID>,
    val alreadyConfirmed: List<UUID>,
    val waiting: List<UUID>,
    val refused: List<BulkRefusal>,
)
