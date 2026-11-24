package bg.taxfiller.filing.service

import bg.taxfiller.filing.CaseRepository
import bg.taxfiller.filing.EngineClient
import bg.taxfiller.filing.ItemRepository
import bg.taxfiller.filing.ProposalRepository
import bg.taxfiller.filing.TaxCase
import bg.taxfiller.filing.dto.DocumentValuesResponse
import bg.taxfiller.filing.event.CaseEventRecorder
import bg.taxfiller.filing.model.DataCategory
import bg.taxfiller.security.Principal
import bg.taxfiller.security.Scopes
import bg.taxfiller.web.ConflictException
import bg.taxfiller.web.NotFoundException
import com.fasterxml.jackson.databind.JsonNode
import org.springframework.stereotype.Service
import org.springframework.transaction.annotation.Transactional
import java.util.UUID

/**
 * One document of a case on its own: the field definitions of its type, the values stored for it, and removing it.
 * Several documents of one type (employers, sold properties, donations) are managed through these.
 */
@Service
class DocumentEntryService(
    private val access: CaseAccessService,
    private val cases: CaseRepository,
    private val items: ItemRepository,
    private val proposals: ProposalRepository,
    private val engine: EngineClient,
    private val events: CaseEventRecorder,
) {
    /** The engine's field list (labels, types, choices) of a document type; 404 `document_type_unknown`. */
    fun fields(
        caseId: UUID,
        docType: String,
        principal: Principal,
        bearerToken: String,
    ): JsonNode {
        val case = access.authorize(caseId, principal, Scopes.DOCUMENTS_READ)
        return engine.documentFields(case.taxYear, docType, bearerToken) ?: throw NotFoundException("document_type_unknown")
    }

    /** What is stored for [documentId]; 404 `document_not_found` when nothing is (a scan nobody confirmed has no values). */
    fun values(
        caseId: UUID,
        documentId: UUID,
        principal: Principal,
    ): DocumentValuesResponse {
        val case = access.authorize(caseId, principal, Scopes.DOCUMENTS_READ)
        events.delegateRead(case, principal, DataCategory.DOCUMENTS)
        val rows = items.forCase(case.id).filter { it.documentId == documentId }
        val first = rows.firstOrNull() ?: throw NotFoundException("document_not_found")
        val source = if (first.source == SOURCE_TYPED) "TYPED" else "SCANNED"
        return DocumentValuesResponse(documentId, first.docType, source, rows.associate { it.key to it.value })
    }

    /**
     * Removes the stored values and any proposal of the document. It is case data, so the version moves (409
     * `case_changed` when [expectedVersion] is stale) and a prepared return drops back to `in_progress`.
     */
    @Transactional
    fun remove(
        caseId: UUID,
        documentId: UUID,
        expectedVersion: Int?,
        principal: Principal,
    ): TaxCase {
        val case = access.authorize(caseId, principal, Scopes.DOCUMENTS_WRITE)
        access.authorize(caseId, principal, Scopes.CASE_WRITE)
        val hadItems = items.deleteForDocument(case.id, documentId)
        val hadProposal = proposals.delete(case.id, documentId)
        if (!hadItems && !hadProposal) throw NotFoundException("document_not_found")
        cases.bumpVersion(case.id, expectedVersion, UUID.fromString(principal.auditActor))
            ?: throw ConflictException("case_changed", "Someone else changed this return")
        return cases.find(case.id)!!
    }

    private companion object {
        const val SOURCE_TYPED = "typed"
    }
}
