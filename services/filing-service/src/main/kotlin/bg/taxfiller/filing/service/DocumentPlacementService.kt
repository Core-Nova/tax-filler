package bg.taxfiller.filing.service

import bg.taxfiller.filing.event.DocumentArrivals
import bg.taxfiller.filing.model.DocumentPlacement
import bg.taxfiller.filing.model.TaxCase
import bg.taxfiller.filing.repository.ProposalRepository
import bg.taxfiller.web.ConflictException
import bg.taxfiller.web.NotFoundException
import bg.taxfiller.web.ProblemException
import org.springframework.http.HttpStatus
import org.springframework.stereotype.Service
import org.springframework.transaction.annotation.Transactional
import java.util.UUID

/**
 * TX21: under which document type a person keeps an uploaded document. The scanner's reading is a proposal, so a document
 * read as something else stays on the tile it was added to until the person keeps it there or moves it. The choice is a
 * label: it stores no value and moves no case version. A document put under another type than the one read cannot be
 * confirmed any more (its fields are of the type read); its values are typed.
 */
@Service
class DocumentPlacementService(
    private val proposals: ProposalRepository,
    private val arrivals: DocumentArrivals,
) {
    /**
     * 400 `doc_type_required` without a usable type key, 404 `proposal_not_found` before the scanner has answered, 409
     * `proposal_already_confirmed` when values are stored from this document: they stay under their type until it is removed.
     * Any key is taken, also one the rule pack does not know (a paper kept beside the return): it decides only where the
     * document is shown, and a value still needs a type of the pack.
     */
    @Transactional
    fun place(
        case: TaxCase,
        documentId: UUID,
        docType: String?,
    ): DocumentPlacement {
        val wanted =
            docType?.takeIf { DOC_TYPE.matches(it) }
                ?: throw ProblemException(HttpStatus.BAD_REQUEST, "doc_type_required", "A document type is required")
        val proposal = proposals.find(case.id, documentId) ?: throw NotFoundException("proposal_not_found")
        if (proposal.status in STORED) throw ConflictException("proposal_already_confirmed")
        proposals.place(case.id, documentId, wanted)
        // an accountant who asked for a document of this type (N12) has it now
        arrivals.added(case.id, documentId, wanted)
        return DocumentPlacement(documentId, wanted, proposal.docType)
    }

    private companion object {
        val DOC_TYPE = Regex("^[a-z][a-z0-9_]{0,63}$")

        /** The document's values are in the return: confirmed as read, or typed over the scan. */
        val STORED = setOf("confirmed", "discarded")
    }
}
