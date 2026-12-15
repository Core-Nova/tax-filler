package bg.taxfiller.filing.model

import java.time.Instant
import java.util.UUID

/** Where a document request stands (N12): open while an item is still requested; complete when none is; cancelled by its requester. */
enum class DocumentRequestStatus(
    val wire: String,
) {
    OPEN("open"),
    COMPLETE("complete"),
    CANCELLED("cancelled"),
    ;

    companion object {
        fun fromWire(value: String): DocumentRequestStatus = entries.first { it.wire == value }
    }
}

/** One requested document: still `requested`, `received` (a document of its kind was added) or `dismissed` by the client. */
enum class RequestItemStatus(
    val wire: String,
) {
    REQUESTED("requested"),
    RECEIVED("received"),
    DISMISSED("dismissed"),
    ;

    companion object {
        fun fromWire(value: String): RequestItemStatus = entries.first { it.wire == value }
    }
}

/** Why the client says they will not send a requested document: a closed list of codes, never free text. */
enum class DismissReason(
    val wire: String,
) {
    DONT_HAVE("dont_have"),
    NOT_APPLICABLE("not_applicable"),
    OTHER("other"),
    ;

    companion object {
        fun fromWire(value: String?): DismissReason? = entries.firstOrNull { it.wire == value }
    }
}

/** A document kind asked for, with the requester's optional short note (sealed when stored). */
data class NewRequestItem(
    val docType: String,
    val note: String?,
)

data class DocumentRequestItem(
    val id: UUID,
    val docType: String,
    val note: String?,
    val status: RequestItemStatus,
    val dismissReason: DismissReason?,
    val receivedDocumentId: UUID?,
    val updatedAt: Instant,
)

/** A list of documents a delegate asked the client for, on one case. [requestedBy] is the delegate's `act.sub`. */
data class DocumentRequest(
    val id: UUID,
    val caseId: UUID,
    val requestedBy: UUID,
    val status: DocumentRequestStatus,
    val createdAt: Instant,
    val updatedAt: Instant,
    val items: List<DocumentRequestItem>,
)

/** Limits of a request (contract `DocumentRequestCreate`). */
object DocumentRequestLimits {
    const val MAX_ITEMS = 20
    const val NOTE_MAX = 200
    val DOC_TYPE = Regex("^[a-z0-9_]{1,64}$")
}

/** One item of one request of one case, as named in the path. */
data class RequestItemRef(
    val caseId: UUID,
    val requestId: UUID,
    val itemId: UUID,
)
