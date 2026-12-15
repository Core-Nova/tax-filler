package bg.taxfiller.filing.dto

import java.time.Instant
import java.util.UUID

/** Body of `POST /v1/cases/{id}/document-requests` (N12): the kinds asked for, each with an optional short note. */
data class CreateDocumentRequestBody(
    val items: List<RequestedItemBody>? = null,
)

data class RequestedItemBody(
    val docType: String? = null,
    val note: String? = null,
)

/** Body of `POST .../items/{itemId}/dismiss`: a reason code (`dont_have`, `not_applicable`, `other`). */
data class DismissItemBody(
    val reason: String? = null,
)

data class DocumentRequestItemDto(
    val id: UUID,
    val docType: String,
    val note: String?,
    val status: String,
    val dismissReason: String?,
    val receivedDocumentId: UUID?,
    val updatedAt: Instant,
)

data class DocumentRequestDto(
    val id: UUID,
    val caseId: UUID,
    val requestedBy: UUID,
    val status: String,
    val createdAt: Instant,
    val updatedAt: Instant,
    val items: List<DocumentRequestItemDto>,
)

data class DocumentRequestListDto(
    val requests: List<DocumentRequestDto>,
)
