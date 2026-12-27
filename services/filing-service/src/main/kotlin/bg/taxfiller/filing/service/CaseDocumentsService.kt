package bg.taxfiller.filing.service

import bg.taxfiller.filing.client.EngineClient
import bg.taxfiller.filing.dto.CaseDocument
import bg.taxfiller.filing.dto.CaseDocumentsResponse
import bg.taxfiller.filing.event.CaseEventRecorder
import bg.taxfiller.filing.model.DataCategory
import bg.taxfiller.filing.model.Proposal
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
        val listed = listedTypes(case, bearerToken)
        val labels = labelsOf(case, listed)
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
        val waiting = byDocument.values.filter { it.documentId !in storedIds }
        val outside = outsideThePack(case, waiting, listed, bearerToken)
        val fromProposals = waiting.map { ofProposal(it, none).copy(outsideReturn = true.takeIf { _ -> shownType(it) in outside }) }
        return CaseDocumentsResponse((fromItems + fromProposals).sortedWith(compareBy({ it.at }, { it.documentId })))
    }

    /** A document whose proposal is not stored as values: proposed, failed, or typed over with nothing left to store. */
    private fun ofProposal(
        p: Proposal,
        none: JsonNode,
    ): CaseDocument =
        when (p.status) {
            // a proposal set aside means the user typed the values instead (nothing was left to store)
            "discarded" -> CaseDocument(p.documentId, shownType(p), "TYPED", "confirmed", none, p.receivedAt)
            "pending" -> CaseDocument(p.documentId, p.docType, "SCANNED", "proposed", p.warnings, p.receivedAt, placedType = p.placedType)
            "confirmed" -> CaseDocument(p.documentId, p.docType, "SCANNED", "confirmed", p.warnings, p.receivedAt)
            else -> CaseDocument(p.documentId, p.docType, "SCANNED", "failed", none, p.receivedAt, placedType = p.placedType)
        }

    /** The type a waiting document is shown under: the person's choice (TX21), else the one read. */
    private fun shownType(p: Proposal): String? = p.placedType ?: p.docType

    /**
     * TX21: the types of the waiting documents the case's pack does not have (an invoice, a letter of an authority): the
     * person's return takes nothing from them. The engine is asked only for a type its list of documents does not name, and
     * when it does not answer nothing is marked.
     */
    private fun outsideThePack(
        case: TaxCase,
        waiting: List<Proposal>,
        listed: Map<String, String?>,
        token: String,
    ): Set<String> =
        waiting
            .filter { it.status == "pending" || it.status == "failed" }
            .mapNotNull { shownType(it) }
            .distinct()
            .filter { it !in listed && runCatching { engine.documentFields(case.jurisdiction, it, token) == null }.getOrDefault(false) }
            .toSet()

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

    /** The types of the engine's list for the case's answers with their `labelField`; empty when it does not answer. */
    private fun listedTypes(
        case: TaxCase,
        token: String,
    ): Map<String, String?> =
        runCatching { engine.requiredDocuments(case.jurisdiction, cases.answers(case.id), token)["documents"] }
            .getOrNull()
            ?.associate { it["docType"].asText() to it["labelField"]?.asText() }
            .orEmpty()

    /**
     * The `labelField` value of each stored document, at most 80 characters. Best effort: when tax-engine does not
     * answer, the list simply has no labels.
     */
    private fun labelsOf(
        case: TaxCase,
        listed: Map<String, String?>,
    ): Map<UUID, String> {
        if (listed.values.all { it == null }) return emptyMap()
        return items
            .forCase(case.id)
            .filter { it.key == listed[it.docType] }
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
