package bg.taxfiller.filing.service

import bg.taxfiller.filing.event.CaseUsageEvents
import bg.taxfiller.filing.model.BulkConfirmation
import bg.taxfiller.filing.model.BulkRefusal
import bg.taxfiller.filing.model.CountryRules
import bg.taxfiller.filing.model.DocumentValues
import bg.taxfiller.filing.model.FeatureFlags
import bg.taxfiller.filing.model.Proposal
import bg.taxfiller.filing.model.TaxCase
import bg.taxfiller.filing.model.UsageMarker
import bg.taxfiller.filing.model.WriteContext
import bg.taxfiller.filing.repository.CaseRepository
import bg.taxfiller.filing.repository.ItemRepository
import bg.taxfiller.filing.repository.ProposalRepository
import bg.taxfiller.web.ConflictException
import bg.taxfiller.web.NotFoundException
import bg.taxfiller.web.ProblemException
import com.fasterxml.jackson.databind.JsonNode
import org.springframework.http.HttpStatus
import org.springframework.stereotype.Service
import org.springframework.transaction.annotation.Transactional
import java.util.UUID

/**
 * K19 (flag `documents.broker_csv`): confirms many pending proposals at once with the values they hold, as a person
 * would by pressing Confirm on each without changing anything. Meant for the documents of a broker CSV import (one per
 * trade, values the person wrote themselves). One case version for the whole call; a proposal that is not ready
 * (no proposal yet, a warning such as another year, a value the field list refuses) is left pending and reported.
 */
@Service
class BulkConfirmationService(
    private val cases: CaseRepository,
    private val proposals: ProposalRepository,
    private val items: ItemRepository,
    private val single: DocumentConfirmationService,
    private val usage: CaseUsageEvents,
    private val countryRules: CountryRules,
    private val flags: FeatureFlags,
) {
    /** 404 while the flag is off for the taxpayer; 400 for an empty or too long list; 409 `case_changed` on a stale If-Match. */
    @Transactional
    fun confirmMany(
        case: TaxCase,
        documentIds: List<UUID>,
        write: WriteContext,
    ): BulkConfirmation {
        if (!flags.enabled(FLAG, case.taxpayerId.toString())) throw NotFoundException()
        if (documentIds.isEmpty() || documentIds.size > MAX_DOCUMENTS) {
            throw ProblemException(HttpStatus.BAD_REQUEST, "validation_failed", "Between 1 and $MAX_DOCUMENTS documents", "documentIds")
        }
        val sorted = Sorted()
        val ready = documentIds.distinct().mapNotNull { ready(case, it, write.bearerToken, sorted) }
        if (ready.isNotEmpty()) store(case, ready, write)
        return BulkConfirmation(
            cases.find(case.id)!!,
            ready.map { it.second.documentId },
            sorted.already,
            sorted.waiting,
            sorted.refused,
        )
    }

    /** The proposal and the values to store, or null after sorting the document into one of the other lists. */
    private fun ready(
        case: TaxCase,
        documentId: UUID,
        token: String,
        sorted: Sorted,
    ): Pair<Proposal, DocumentValues>? {
        val p = proposals.find(case.id, documentId)
        val refusal = p?.let { refusalOf(it) }
        when {
            p == null -> sorted.waiting += documentId
            refusal == ALREADY -> sorted.already += documentId
            refusal != null -> sorted.refused += BulkRefusal(documentId, refusal, null)
            else -> return checked(case, p, token, sorted)
        }
        return null
    }

    private fun refusalOf(p: Proposal): String? =
        when {
            p.status == "confirmed" -> ALREADY
            p.status != "pending" || p.docType == null || p.keptElsewhere -> "proposal_not_confirmable"
            p.warnings.size() > 0 -> "proposal_has_warnings"
            else -> null
        }

    private fun checked(
        case: TaxCase,
        p: Proposal,
        token: String,
        sorted: Sorted,
    ): Pair<Proposal, DocumentValues>? {
        val docType = p.docType!!
        return try {
            val values = single.validated(case, docType, proposedValues(p.fields), token, skipUnknown = true)
            p to DocumentValues(p.documentId, docType, p.documentId.toString(), values)
        } catch (e: ProblemException) {
            if (e.status != HttpStatus.BAD_REQUEST) throw e
            sorted.refused += BulkRefusal(p.documentId, e.code, e.detail)
            null
        }
    }

    private fun store(
        case: TaxCase,
        ready: List<Pair<Proposal, DocumentValues>>,
        write: WriteContext,
    ) {
        val actor = UUID.fromString(write.principal.auditActor)
        cases.bumpVersion(case.id, write.ifMatch?.trim('"')?.toIntOrNull(), actor)
            ?: throw ConflictException("case_changed", "Someone else changed this return")
        val identifiers = countryRules.identifiers(case.jurisdiction)
        ready.forEach { (proposal, document) ->
            items.replaceForDocument(case.id, document, actor)
            proposals.setStatus(document.documentId, "confirmed")
            usage.proposalConfirmed(case, document.docType, FieldCorrections.count(proposal.fields, document.values, identifiers))
        }
        if (cases.claimFirst(case.id, UsageMarker.DOCUMENTS_STARTED)) usage.documentsStarted(case)
    }

    /** The proposal's fields as a Confirm request would send them: key to the value as read (text or yes/no). */
    private fun proposedValues(fields: JsonNode): Map<String, Any?> =
        fields
            .filter { it["key"]?.isTextual == true }
            .associate { f ->
                val v = f["value"]
                f["key"].asText() to
                    when {
                        v == null || v.isNull -> null
                        v.isBoolean -> v.asBoolean()
                        else -> v.asText()
                    }
            }

    private class Sorted {
        val already = mutableListOf<UUID>()
        val waiting = mutableListOf<UUID>()
        val refused = mutableListOf<BulkRefusal>()
    }

    companion object {
        const val FLAG = "documents.broker_csv"

        /** The import's row limit is 5000; one call confirms at most this many (the client sends them in slices). */
        const val MAX_DOCUMENTS = 500
        private const val ALREADY = "already_confirmed"
    }
}
