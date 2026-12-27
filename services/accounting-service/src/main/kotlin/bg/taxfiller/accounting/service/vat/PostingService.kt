package bg.taxfiller.accounting.service.vat

import bg.taxfiller.accounting.model.Caller
import bg.taxfiller.accounting.model.Stored
import bg.taxfiller.accounting.model.ValidationFailedException
import bg.taxfiller.accounting.model.vat.EntrySource
import bg.taxfiller.accounting.model.vat.PostedDocument
import bg.taxfiller.accounting.model.vat.PostingProposal
import bg.taxfiller.accounting.model.vat.PostingRequest
import bg.taxfiller.accounting.model.vat.ProposedRow
import bg.taxfiller.accounting.model.vat.SourceDocument
import bg.taxfiller.accounting.model.vat.VatEngine
import bg.taxfiller.accounting.model.vat.VatPeriod
import bg.taxfiller.accounting.service.CreateRequest
import bg.taxfiller.accounting.service.IdempotentCreates
import bg.taxfiller.accounting.service.RecordSupport
import java.util.UUID

/** A confirmed firm document to put into the ledgers of a month. */
data class DocumentPosting(
    val periodId: UUID,
    val document: SourceDocument,
    val facts: PostingRequest,
)

/**
 * Turns a confirmed document into draft entries: tax-engine proposes the rows, a person marks them ready. The facts
 * come with the request, read from document-service by whoever calls; this service keeps the document's id and version.
 */
class PostingService(
    private val periods: PeriodService,
    private val entries: EntryService,
    private val engine: VatEngine,
    private val support: RecordSupport,
    private val creates: IdempotentCreates,
) {
    /** The proposal alone: nothing is stored. */
    fun propose(
        caller: Caller,
        posting: DocumentPosting,
    ): PostingProposal {
        if (posting.facts.lines.isEmpty()) throw ValidationFailedException("lines", "required")
        val period = support.transactions.inFirm(caller.firmId) { periods.openForEntries(caller, posting.periodId) }
        return engine.propose(period.data.month.year, posting.facts)
    }

    /** Stores the proposed rows as drafts, or none when tax-engine has no proposal (a person types the entry then). */
    fun post(
        caller: Caller,
        request: CreateRequest,
        posting: DocumentPosting,
    ): PostedDocument {
        val proposal = propose(caller, posting)
        val ids =
            creates.many(caller, request) {
                val period = periods.openForEntries(caller, posting.periodId)
                entries.add(caller, period, proposal.rows.map { draft(period, posting.document, proposal, it) })
            }
        return PostedDocument(proposal, ids.map { entries.get(caller, it) })
    }

    private fun draft(
        period: Stored<VatPeriod>,
        document: SourceDocument,
        proposal: PostingProposal,
        row: ProposedRow,
    ): NewEntry {
        val reasons =
            proposal.personReasons.map { it.key } +
                listOfNotNull(
                    UNCONFIRMED_RULE.takeIf { row.verify },
                    OTHER_PERIOD.takeIf { row.month != null && row.month != period.data.month },
                )
        return NewEntry(EntryRules.stored(row.fields), EntrySource.DOCUMENT, document, needsPerson = reasons.distinct())
    }

    private companion object {
        /** The pack marks the treatment as not confirmed by a primary source. */
        const val UNCONFIRMED_RULE = "unconfirmed_rule"

        /** By its dates the document belongs to another month than the one it is posted in. */
        const val OTHER_PERIOD = "other_period"
    }
}
