package bg.taxfiller.filing.service

import bg.taxfiller.filing.client.EngineClient
import bg.taxfiller.filing.dto.CaseDocument
import bg.taxfiller.filing.dto.CaseDocumentsResponse
import bg.taxfiller.filing.event.CaseEventRecorder
import bg.taxfiller.filing.model.DataCategory
import bg.taxfiller.filing.model.ProposalView
import bg.taxfiller.filing.model.TaxCase
import bg.taxfiller.filing.repository.CaseRepository
import bg.taxfiller.filing.repository.ItemRepository
import bg.taxfiller.filing.repository.ProposalRepository
import bg.taxfiller.security.Principal
import bg.taxfiller.web.NotFoundException
import com.fasterxml.jackson.databind.JsonNode
import com.fasterxml.jackson.databind.ObjectMapper
import org.springframework.stereotype.Service
import java.util.UUID

/** The documents of a case as the user sees them: what the engine requires, what is stored or proposed, one proposal. */
@Service
class CaseDocumentsService(
    private val cases: CaseRepository,
    private val proposals: ProposalRepository,
    private val items: ItemRepository,
    private val engine: EngineClient,
    private val events: CaseEventRecorder,
) {
    /** The engine's required-documents JSON for the case's answers. */
    fun required(
        case: TaxCase,
        bearerToken: String,
    ): JsonNode = engine.requiredDocuments(case.jurisdiction, cases.answers(case.id), bearerToken)

    /**
     * The documents that have a proposal or stored values in this case, by source. Typed-by-hand documents
     * appear here even though document-service may never have seen them. Contains no field values except the
     * short `label` (the value of the type's `labelField`, e.g. an employer or recipient name).
     */
    fun documents(
        case: TaxCase,
        principal: Principal,
        bearerToken: String,
    ): CaseDocumentsResponse {
        events.delegateRead(case, principal, DataCategory.DOCUMENTS)
        val stored = items.documentsForCase(case.id)
        val byDocument = proposals.forCase(case.id).associateBy { it.documentId }
        val none = JSON.createArrayNode()
        val labels = labelsOf(case, bearerToken)
        val fromItems =
            stored.map {
                val typed = it.source == SOURCE_TYPED
                val warnings = if (typed) none else byDocument[it.documentId]?.warnings ?: none
                CaseDocument(
                    it.documentId,
                    it.docType,
                    if (typed) "TYPED" else "SCANNED",
                    "confirmed",
                    warnings,
                    it.at,
                    labels[it.documentId],
                )
            }
        val storedIds = stored.map { it.documentId }.toSet()
        val fromProposals =
            byDocument.values.filter { it.documentId !in storedIds }.map {
                when (it.status) {
                    // a proposal set aside means the user typed the values instead (nothing was left to store)
                    "discarded" -> CaseDocument(it.documentId, it.docType, "TYPED", "confirmed", none, it.receivedAt)
                    "pending" -> CaseDocument(it.documentId, it.docType, "SCANNED", "proposed", it.warnings, it.receivedAt)
                    "confirmed" -> CaseDocument(it.documentId, it.docType, "SCANNED", "confirmed", it.warnings, it.receivedAt)
                    else -> CaseDocument(it.documentId, it.docType, "SCANNED", "failed", none, it.receivedAt)
                }
            }
        return CaseDocumentsResponse((fromItems + fromProposals).sortedWith(compareBy({ it.at }, { it.documentId })))
    }

    /** One proposal with its type's field definitions; 404 `proposal_not_found`. */
    fun proposal(
        case: TaxCase,
        documentId: UUID,
        principal: Principal,
        bearerToken: String,
    ): ProposalView {
        events.delegateRead(case, principal, DataCategory.DOCUMENTS)
        val p = proposals.find(case.id, documentId) ?: throw NotFoundException("proposal_not_found")
        return ProposalView(p, p.docType?.let { engine.documentFields(case.jurisdiction, it, bearerToken) })
    }

    /**
     * The `labelField` value of each stored document, at most 80 characters. Best effort: when tax-engine does not
     * answer, the list simply has no labels.
     */
    private fun labelsOf(
        case: TaxCase,
        token: String,
    ): Map<UUID, String> {
        val fieldOf =
            runCatching { engine.requiredDocuments(case.jurisdiction, cases.answers(case.id), token)["documents"] }
                .getOrNull()
                ?.mapNotNull { d -> d["labelField"]?.asText()?.let { d["docType"].asText() to it } }
                ?.toMap()
                .orEmpty()
        if (fieldOf.isEmpty()) return emptyMap()
        return items
            .forCase(case.id)
            .filter { it.key == fieldOf[it.docType] }
            .mapNotNull { row -> (row.value as? String)?.trim()?.takeIf { it.isNotEmpty() }?.let { row.documentId to it.take(MAX_LABEL) } }
            .toMap()
    }

    private companion object {
        const val SOURCE_TYPED = "typed"
        const val MAX_LABEL = 80

        /** Builds the empty warning lists (a plain JSON tree: no module or date type is involved). */
        val JSON = ObjectMapper()
    }
}
