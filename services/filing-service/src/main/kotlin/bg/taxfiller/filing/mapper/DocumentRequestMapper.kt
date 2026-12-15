package bg.taxfiller.filing.mapper

import bg.taxfiller.filing.dto.CreateDocumentRequestBody
import bg.taxfiller.filing.dto.DocumentRequestDto
import bg.taxfiller.filing.dto.DocumentRequestItemDto
import bg.taxfiller.filing.model.DocumentRequest
import bg.taxfiller.filing.model.NewRequestItem

/** Document requests (N12) between the wire shape and the model. */
object DocumentRequestMapper {
    /** A missing kind becomes blank, which the service refuses as `validation_failed`. */
    fun items(body: CreateDocumentRequestBody): List<NewRequestItem> =
        body.items.orEmpty().map { NewRequestItem(it.docType.orEmpty(), it.note) }

    fun toDto(request: DocumentRequest) =
        DocumentRequestDto(
            id = request.id,
            caseId = request.caseId,
            requestedBy = request.requestedBy,
            status = request.status.wire,
            createdAt = request.createdAt,
            updatedAt = request.updatedAt,
            items =
                request.items.map {
                    DocumentRequestItemDto(
                        it.id,
                        it.docType,
                        it.note,
                        it.status.wire,
                        it.dismissReason?.wire,
                        it.receivedDocumentId,
                        it.updatedAt,
                    )
                },
        )
}
