package bg.taxfiller.accounting.service.books

import bg.taxfiller.accounting.model.Caller
import bg.taxfiller.accounting.model.NothingToPostException
import bg.taxfiller.accounting.model.ValidationFailedException
import bg.taxfiller.accounting.model.books.ProposalRequest
import bg.taxfiller.accounting.model.books.ProposalResult
import bg.taxfiller.accounting.model.books.SkippedRecord
import bg.taxfiller.accounting.service.CreateRequest
import bg.taxfiller.accounting.service.IdempotentCreates

/**
 * Turns records of the service into draft entries by the posting rules. It never posts: each draft says its rule and its
 * reasons, and a person posts, changes or deletes it.
 */
class ProposalService(
    proposers: List<Proposer>,
    private val journal: Journal,
    private val entries: JournalService,
    private val chart: ChartOfAccounts,
    private val gate: BookGate,
    private val creates: IdempotentCreates,
) {
    private val bySource = proposers.associateBy { it.source }

    /** Stores the drafts; what was left out is said once, with the first answer to the request. */
    fun propose(
        caller: Caller,
        create: CreateRequest,
        request: ProposalRequest,
    ): ProposalResult {
        val proposer = bySource[request.source] ?: throw ValidationFailedException("source", "invalid")
        if (request.refs.size > MAX_REFS) throw ValidationFailedException("refs", "too_many")
        val skipped = mutableListOf<SkippedRecord>()
        val ids =
            creates.many(caller, create) {
                val home = gate.enter(caller, request.entityId)
                val proposed = proposer.propose(ProposalTask(caller, home, request, chart.of(home)))
                if (proposed.isEmpty()) throw NothingToPostException()
                skipped += proposed.mapNotNull { one -> one.skipped?.let { SkippedRecord(one.ref, it) } }
                proposed.mapNotNull { one -> one.entry?.let { journal.insert(caller, home, it).also(one.then).id } }
            }
        val views = gate.support.transactions.inFirm(caller.firmId) { ids.mapNotNull { journal.find(caller.firmId, it) } }
        return ProposalResult(views.map { entries.view(caller, it) }, skipped)
    }

    private companion object {
        const val MAX_REFS = 500
    }
}
