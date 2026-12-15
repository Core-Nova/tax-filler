package bg.taxfiller.filing.event

import bg.taxfiller.filing.service.DocumentRequestService
import org.springframework.stereotype.Component
import java.util.UUID

/**
 * Where a document is recorded in a case (a scan's proposal, a confirmation, a typed entry), this tells the document
 * requests (N12), so an open item of the same kind is marked received. Runs in the caller's transaction.
 */
interface DocumentArrivals {
    fun added(
        caseId: UUID,
        documentId: UUID,
        docType: String,
    )
}

@Component
class RequestedDocumentArrivals(
    private val requests: DocumentRequestService,
) : DocumentArrivals {
    override fun added(
        caseId: UUID,
        documentId: UUID,
        docType: String,
    ) = requests.documentAdded(caseId, documentId, docType)
}
