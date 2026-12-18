package bg.taxfiller.filing.service

import bg.taxfiller.filing.client.EngineClient
import bg.taxfiller.filing.dto.DocumentValuesResponse
import bg.taxfiller.filing.event.CaseEventRecorder
import bg.taxfiller.filing.event.CaseHistoryRecorder
import bg.taxfiller.filing.model.DataCategory
import bg.taxfiller.filing.model.HistoryChange
import bg.taxfiller.filing.model.HistoryKind
import bg.taxfiller.filing.model.TaxCase
import bg.taxfiller.filing.repository.CaseRepository
import bg.taxfiller.filing.repository.ItemRepository
import bg.taxfiller.filing.repository.ProposalRepository
import bg.taxfiller.security.Principal
import bg.taxfiller.security.authz.Permission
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
    private val history: CaseHistoryRecorder,
) {
    /** The engine's field list (labels, types, choices) of a document type; 404 `document_type_unknown`. */
    fun fields(
        caseId: UUID,
        docType: String,
        principal: Principal,
        bearerToken: String,
    ): JsonNode {
        val case = access.authorize(caseId, principal, Permission.DOCUMENT_READ)
        return engine.documentFields(case.jurisdiction, docType, bearerToken) ?: throw NotFoundException("document_type_unknown")
    }

    /** What is stored for [documentId]; 404 `document_not_found` when nothing is (a scan nobody confirmed has no values). */
    fun values(
        caseId: UUID,
        documentId: UUID,
        principal: Principal,
    ): DocumentValuesResponse {
        val case = access.authorize(caseId, principal, Permission.DOCUMENT_READ)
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
        val case = access.authorize(caseId, principal, Permission.DOCUMENT_UPLOAD, Permission.CASE_WRITE)
        val before = items.valuesOf(case.id, documentId)
        val hadItems = items.deleteForDocument(case.id, documentId)
        val hadProposal = proposals.delete(case.id, documentId)
        if (!hadItems && !hadProposal) throw NotFoundException("document_not_found")
        val actor = UUID.fromString(principal.auditActor)
        val version =
            cases.bumpVersion(case.id, expectedVersion, actor)
                ?: throw ConflictException("case_changed", "Someone else changed this return")
        if (before != null) {
            history.record(HistoryChange(case.id, HistoryKind.DOCUMENT_REMOVED, documentId.toString(), actor, version, before, null))
        }
        return cases.find(case.id)!!
    }

    private companion object {
        const val SOURCE_TYPED = "typed"
    }
}
