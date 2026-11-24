package bg.taxfiller.filing

import bg.taxfiller.filing.event.CaseEventRecorder
import bg.taxfiller.filing.model.DataCategory
import bg.taxfiller.security.Principal
import bg.taxfiller.security.Scopes
import bg.taxfiller.web.ConflictException
import bg.taxfiller.web.NotFoundException
import bg.taxfiller.web.ProblemException
import com.fasterxml.jackson.annotation.JsonInclude
import com.fasterxml.jackson.databind.JsonNode
import com.fasterxml.jackson.databind.ObjectMapper
import jakarta.servlet.http.HttpServletRequest
import org.springframework.http.HttpStatus
import org.springframework.transaction.annotation.Transactional
import org.springframework.web.bind.annotation.GetMapping
import org.springframework.web.bind.annotation.PathVariable
import org.springframework.web.bind.annotation.PostMapping
import org.springframework.web.bind.annotation.RequestBody
import org.springframework.web.bind.annotation.RequestHeader
import org.springframework.web.bind.annotation.RestController
import java.time.Instant
import java.util.UUID

data class ConfirmRequest(
    val fields: Map<String, Any?> = emptyMap(),
)

data class ManualRequest(
    val docType: String?,
    val fields: Map<String, Any?> = emptyMap(),
)

@JsonInclude(JsonInclude.Include.NON_NULL)
data class ProposalField(
    val key: String,
    val label: JsonNode,
    val type: String,
    val required: Boolean,
    val value: Any?,
    val confidence: Double,
    val page: Int?,
    val bbox: JsonNode?,
    val checks: JsonNode?,
)

@JsonInclude(JsonInclude.Include.NON_NULL)
data class ProposalResponse(
    val documentId: UUID,
    val status: String,
    val docType: String?,
    val reason: String?,
    val receivedAt: Instant,
    val fields: List<ProposalField>,
    val warnings: JsonNode,
)

data class StoredValue(
    val key: String,
    val value: Any?,
)

data class ItemsResponse(
    val case: CaseResponse,
    val documentId: UUID,
    val docType: String,
    val source: String,
    val items: List<StoredValue>,
)

/** One document's contribution to the case: where its values came from and how far it is. */
@JsonInclude(JsonInclude.Include.NON_NULL)
data class CaseDocument(
    val documentId: UUID,
    val docType: String?,
    /** `SCANNED` (read from an upload) or `TYPED` (entered by hand). */
    val source: String,
    /** `proposed` (waiting for the user), `confirmed`, or `failed` (could not be read). */
    val status: String,
    val warnings: JsonNode,
    /** When this entry last changed. */
    val at: Instant,
    /** A short name for the document ("Acme Ltd") from the type's `labelField`, when it is stored and filled in. */
    val label: String? = null,
)

data class CaseDocumentsResponse(
    val documents: List<CaseDocument>,
)

@RestController
class DocumentController(
    private val cases: CaseRepository,
    private val proposals: ProposalRepository,
    private val items: ItemRepository,
    private val engine: EngineClient,
    private val json: ObjectMapper,
    private val usage: CaseUsageEvents,
    private val events: CaseEventRecorder,
) {
    @GetMapping("/cases/{id}/documents/required")
    fun required(
        @PathVariable id: UUID,
        principal: Principal,
        request: HttpServletRequest,
    ): JsonNode {
        val case = authorized(id, principal, Scopes.DOCUMENTS_READ)
        return engine.requiredDocuments(case.taxYear, cases.answers(case.id), request.bearer())
    }

    /**
     * The documents that have a proposal or stored values in this case, by source. Typed-by-hand documents
     * appear here even though document-service may never have seen them. Contains no field values except the
     * short `label` (the value of the type's `labelField`, e.g. an employer or recipient name).
     */
    @GetMapping("/cases/{id}/documents")
    fun documents(
        @PathVariable id: UUID,
        principal: Principal,
        request: HttpServletRequest,
    ): CaseDocumentsResponse {
        val case = authorized(id, principal, Scopes.DOCUMENTS_READ)
        events.delegateRead(case, principal, DataCategory.DOCUMENTS)
        val stored = items.documentsForCase(case.id)
        val byDocument = proposals.forCase(case.id).associateBy { it.documentId }
        val none = json.createArrayNode()
        val labels = labelsOf(case, request.bearer())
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

    /**
     * The `labelField` value of each stored document, at most 80 characters. Best effort: when tax-engine does not
     * answer, the list simply has no labels.
     */
    private fun labelsOf(
        case: TaxCase,
        token: String,
    ): Map<UUID, String> {
        val fieldOf =
            runCatching { engine.requiredDocuments(case.taxYear, cases.answers(case.id), token)["documents"] }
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

    @GetMapping("/cases/{id}/proposals/{documentId}")
    fun proposal(
        @PathVariable id: UUID,
        @PathVariable documentId: UUID,
        principal: Principal,
        request: HttpServletRequest,
    ): ProposalResponse {
        val case = authorized(id, principal, Scopes.DOCUMENTS_READ)
        events.delegateRead(case, principal, DataCategory.DOCUMENTS)
        val p = proposals.find(case.id, documentId) ?: throw NotFoundException("proposal_not_found")
        val labels = p.docType?.let { engine.documentFields(case.taxYear, it, request.bearer()) }
        return ProposalResponse(p.documentId, p.status, p.docType, p.reason, p.receivedAt, merge(p, labels), p.warnings)
    }

    @PostMapping("/cases/{id}/proposals/{documentId}/confirm")
    @Transactional
    fun confirm(
        @PathVariable id: UUID,
        @PathVariable documentId: UUID,
        @RequestBody body: ConfirmRequest,
        @RequestHeader(name = "If-Match", required = false) ifMatch: String?,
        principal: Principal,
        request: HttpServletRequest,
    ): ItemsResponse {
        val case = authorizedToWrite(id, principal)
        val p = proposals.find(case.id, documentId) ?: throw NotFoundException("proposal_not_found")
        when (p.status) {
            "pending" -> Unit
            "confirmed" -> throw ConflictException("proposal_already_confirmed")
            else -> throw ConflictException("proposal_not_confirmable")
        }
        val docType = p.docType ?: throw ConflictException("proposal_not_confirmable")
        val values = validated(case, docType, body.fields, request.bearer())
        store(case, documentId, docType, documentId.toString(), values, ifMatch, principal)
        proposals.setStatus(documentId, "confirmed")
        announceDocuments(case)
        usage.proposalConfirmed(case, docType, FieldCorrections.count(p.fields, values))
        return response(case.id, documentId, docType, documentId.toString(), values)
    }

    @PostMapping("/cases/{id}/documents/{documentId}/manual")
    @Transactional
    fun manual(
        @PathVariable id: UUID,
        @PathVariable documentId: UUID,
        @RequestBody body: ManualRequest,
        @RequestHeader(name = "If-Match", required = false) ifMatch: String?,
        principal: Principal,
        request: HttpServletRequest,
    ): ItemsResponse {
        val case = authorizedToWrite(id, principal)
        val docType =
            body.docType?.takeIf { it.isNotBlank() }
                ?: throw ProblemException(HttpStatus.BAD_REQUEST, "doc_type_required", "A document type is required")
        val existing = proposals.find(case.id, documentId)
        if (existing?.status == "confirmed") throw ConflictException("proposal_already_confirmed")
        val values = validated(case, docType, body.fields, request.bearer())
        store(case, documentId, docType, SOURCE_TYPED, values, ifMatch, principal)
        // the user typed it instead: a waiting proposal for this document is set aside
        if (existing?.status == "pending") proposals.setStatus(documentId, "discarded")
        announceDocuments(case)
        return response(case.id, documentId, docType, SOURCE_TYPED, values)
    }

    /** `case.documents_started` goes out once per case, at the first confirmed or typed document. */
    private fun announceDocuments(case: TaxCase) {
        if (cases.claimFirst(case.id, UsageMarker.DOCUMENTS_STARTED)) usage.documentsStarted(case)
    }

    private fun store(
        case: TaxCase,
        documentId: UUID,
        docType: String,
        source: String,
        values: Map<String, Any>,
        ifMatch: String?,
        principal: Principal,
    ) {
        cases.bumpVersion(case.id, ifMatch?.trim('"')?.toIntOrNull(), UUID.fromString(principal.auditActor))
            ?: throw ConflictException("case_changed", "Someone else changed this return")
        items.replaceForDocument(case.id, documentId, docType, source, values, UUID.fromString(principal.auditActor))
    }

    private fun response(
        caseId: UUID,
        documentId: UUID,
        docType: String,
        source: String,
        values: Map<String, Any>,
    ) = ItemsResponse(
        cases.find(caseId)!!.toResponse(),
        documentId,
        docType,
        source,
        values.map { StoredValue(it.key, it.value) },
    )

    /** Checks keys and values against the engine's field list for the document type; blank optional values are skipped. */
    private fun validated(
        case: TaxCase,
        docType: String,
        submitted: Map<String, Any?>,
        token: String,
    ): Map<String, Any> {
        val spec =
            engine.documentFields(case.taxYear, docType, token)
                ?: throw ProblemException(HttpStatus.BAD_REQUEST, "unknown_document_type", "Unknown document type")
        val defs = spec["fields"].associateBy { it["key"].asText() }
        val result = LinkedHashMap<String, Any>()
        submitted.forEach { (key, raw) ->
            val def = defs[key] ?: throw problem("unknown_field", key)
            if (FieldValues.isBlank(raw)) return@forEach
            result[key] =
                try {
                    FieldValues.normalize(def["type"].asText(), raw, def["options"]?.map { it["value"].asText() }.orEmpty())
                } catch (e: InvalidFieldValue) {
                    throw problem(e.code, key)
                }
        }
        defs.values.filter { it["required"]?.asBoolean() == true && it["key"].asText() !in result }.forEach {
            throw problem("required", it["key"].asText())
        }
        return result
    }

    /** The field key goes in `detail`; the value never does. */
    private fun problem(
        code: String,
        key: String,
    ) = ProblemException(HttpStatus.BAD_REQUEST, code, "The value is not valid", key)

    /** The scanner's fields with their labels; fields the scanner did not find are listed empty so they can be typed. */
    private fun merge(
        p: Proposal,
        labels: JsonNode?,
    ): List<ProposalField> {
        val found = p.fields.associateBy { it["key"].asText() }
        val defs = labels?.get("fields")?.toList().orEmpty()
        val known =
            defs.map { d ->
                val key = d["key"].asText()
                val f = found[key]
                field(key, d["label"], d["type"].asText(), d["required"]?.asBoolean() == true, f)
            }
        val knownKeys = defs.map { it["key"].asText() }.toSet()
        val extra =
            p.fields.filter { it["key"].asText() !in knownKeys }.map {
                val key = it["key"].asText()
                field(key, json.valueToTree(mapOf("bg" to key, "en" to key)), it["type"]?.asText() ?: "text", false, it)
            }
        return known + extra
    }

    private fun field(
        key: String,
        label: JsonNode,
        type: String,
        required: Boolean,
        f: JsonNode?,
    ) = ProposalField(
        key = key,
        label = label,
        type = type,
        required = required,
        value = f?.get("value")?.takeIf { !it.isNull }?.let { json.treeToValue(it, Any::class.java) },
        confidence = f?.get("confidence")?.takeIf { it.isNumber }?.asDouble() ?: 0.0,
        page = f?.get("page")?.takeIf { it.isNumber }?.asInt(),
        bbox = f?.get("bbox")?.takeIf { !it.isNull },
        checks = f?.get("checks")?.takeIf { !it.isNull },
    )

    /** Reading needs `documents:read`; a stranger's or missing case is a 404. */
    private fun authorized(
        id: UUID,
        principal: Principal,
        scope: String,
    ): TaxCase {
        val case = cases.find(id) ?: throw NotFoundException("case_not_found")
        if (!principal.mayAct(case.taxpayerId.toString(), scope, case.taxYear)) throw NotFoundException("case_not_found")
        return case
    }

    /** Confirming and typing change the case, so a delegate needs both `documents:write` and `case:write`. */
    private fun authorizedToWrite(
        id: UUID,
        principal: Principal,
    ): TaxCase {
        val case = authorized(id, principal, Scopes.DOCUMENTS_WRITE)
        if (!principal.mayAct(case.taxpayerId.toString(), Scopes.CASE_WRITE, case.taxYear)) throw NotFoundException("case_not_found")
        return case
    }

    private fun HttpServletRequest.bearer(): String = getHeader("Authorization").substring(7).trim()

    private fun TaxCase.toResponse() = CaseResponse(id, taxYear, currency.name, status, version, outcome)

    private companion object {
        const val SOURCE_TYPED = "typed"
        const val MAX_LABEL = 80
    }
}
