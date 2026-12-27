package bg.taxfiller.filing.service

import bg.taxfiller.filing.client.EngineClient
import bg.taxfiller.filing.event.CaseUsageEvents
import bg.taxfiller.filing.model.CountryRules
import bg.taxfiller.filing.model.DocumentValues
import bg.taxfiller.filing.model.InvalidFieldValue
import bg.taxfiller.filing.model.StoredEntry
import bg.taxfiller.filing.model.TaxCase
import bg.taxfiller.filing.model.UsageMarker
import bg.taxfiller.filing.model.WriteContext
import bg.taxfiller.filing.repository.CaseRepository
import bg.taxfiller.filing.repository.ItemRepository
import bg.taxfiller.filing.repository.ProposalRepository
import bg.taxfiller.security.Principal
import bg.taxfiller.web.ConflictException
import bg.taxfiller.web.NotFoundException
import bg.taxfiller.web.ProblemException
import org.springframework.http.HttpStatus
import org.springframework.stereotype.Service
import org.springframework.transaction.annotation.Transactional
import java.util.UUID

/**
 * Stores the values of a document in a case: a scanner proposal the user confirmed (with corrections) or values the
 * user typed by hand. Values are checked against the engine's field list of the type; the case version moves.
 */
@Service
class DocumentConfirmationService(
    private val cases: CaseRepository,
    private val proposals: ProposalRepository,
    private val items: ItemRepository,
    private val engine: EngineClient,
    private val usage: CaseUsageEvents,
    private val countryRules: CountryRules,
) {
    /** Confirms a pending proposal with [fields]; 404 `proposal_not_found`, 409 when it is not pending. */
    @Transactional
    fun confirm(
        case: TaxCase,
        documentId: UUID,
        fields: Map<String, Any?>,
        write: WriteContext,
    ): StoredEntry {
        val p = proposals.find(case.id, documentId) ?: throw NotFoundException("proposal_not_found")
        when (p.status) {
            "pending" -> Unit
            "confirmed" -> throw ConflictException("proposal_already_confirmed")
            else -> throw ConflictException("proposal_not_confirmable")
        }
        // TX21: kept under another type than the one read: its values are typed there, never stored as the type read
        val docType = p.docType?.takeUnless { p.keptElsewhere } ?: throw ConflictException("proposal_not_confirmable")
        val values = validated(case, docType, fields, write.bearerToken)
        val document = DocumentValues(documentId, docType, documentId.toString(), values)
        store(case, document, write.ifMatch, write.principal)
        proposals.setStatus(documentId, "confirmed")
        announceDocuments(case)
        usage.proposalConfirmed(case, docType, FieldCorrections.count(p.fields, values, countryRules.identifiers(case.jurisdiction)))
        return StoredEntry(cases.find(case.id)!!, document)
    }

    /** Stores typed values for [documentId]; a waiting proposal is set aside, a confirmed one refuses (409). */
    @Transactional
    fun manual(
        case: TaxCase,
        documentId: UUID,
        docType: String,
        fields: Map<String, Any?>,
        write: WriteContext,
    ): StoredEntry {
        val existing = proposals.find(case.id, documentId)
        if (existing?.status == "confirmed") throw ConflictException("proposal_already_confirmed")
        val values = validated(case, docType, fields, write.bearerToken)
        val document = DocumentValues(documentId, docType, SOURCE_TYPED, values)
        store(case, document, write.ifMatch, write.principal)
        // the user typed it instead: a waiting proposal for this document is set aside
        if (existing?.status == "pending") proposals.setStatus(documentId, "discarded")
        announceDocuments(case)
        return StoredEntry(cases.find(case.id)!!, document)
    }

    /** `case.documents_started` goes out once per case, at the first confirmed or typed document. */
    private fun announceDocuments(case: TaxCase) {
        if (cases.claimFirst(case.id, UsageMarker.DOCUMENTS_STARTED)) usage.documentsStarted(case)
    }

    private fun store(
        case: TaxCase,
        document: DocumentValues,
        ifMatch: String?,
        principal: Principal,
    ) {
        cases.bumpVersion(case.id, ifMatch?.trim('"')?.toIntOrNull(), UUID.fromString(principal.auditActor))
            ?: throw ConflictException("case_changed", "Someone else changed this return")
        items.replaceForDocument(case.id, document, UUID.fromString(principal.auditActor))
    }

    /**
     * Checks keys and values against the engine's field list for the document type; blank optional values are skipped.
     * Throws a 400 [ProblemException] whose `detail` is the field key (never the value). Also used by [BulkConfirmationService],
     * which passes [skipUnknown]: a proposal's key that the type's field list does not have is left out, as the confirm
     * screen leaves it out.
     */
    fun validated(
        case: TaxCase,
        docType: String,
        submitted: Map<String, Any?>,
        token: String,
        skipUnknown: Boolean = false,
    ): Map<String, Any> {
        val spec =
            engine.documentFields(case.jurisdiction, docType, token)
                ?: throw ProblemException(HttpStatus.BAD_REQUEST, "unknown_document_type", "Unknown document type")
        val defs = spec["fields"].associateBy { it["key"].asText() }
        val identifiers = countryRules.identifiers(case.jurisdiction)
        val result = LinkedHashMap<String, Any>()
        submitted.forEach { (key, raw) ->
            val def = defs[key] ?: if (skipUnknown) return@forEach else throw problem("unknown_field", key)
            if (FieldValues.isBlank(raw)) return@forEach
            result[key] =
                try {
                    FieldValues.normalize(def["type"].asText(), raw, identifiers, def["options"]?.map { it["value"].asText() }.orEmpty())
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

    private companion object {
        const val SOURCE_TYPED = "typed"
    }
}
