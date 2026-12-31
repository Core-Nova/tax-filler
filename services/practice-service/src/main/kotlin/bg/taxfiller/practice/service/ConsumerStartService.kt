package bg.taxfiller.practice.service

import bg.taxfiller.practice.model.ClientGroupKind
import bg.taxfiller.practice.model.ConsumerContract
import bg.taxfiller.practice.model.ConsumerTerms
import bg.taxfiller.practice.model.ProposalKind
import bg.taxfiller.practice.model.RecordTables
import bg.taxfiller.practice.repository.ConsumerContractStore
import java.time.Clock
import java.time.LocalDate
import java.util.UUID

/**
 * Starts the work of consumers' contracts that waited for their withdrawal period to end (V44): makes the engagements,
 * none starting before that day, and publishes `practice.proposal.signed.v1`, from which work-service makes the jobs. Runs
 * whatever the flags say (the contract was made while they were on), once per contract (`started_at`, rows locked), and
 * leaves a former client group's alone until it is taken back.
 */
class ConsumerStartService(
    private val core: RecordCore,
    private val contracts: ConsumerContractStore,
    private val effects: SigningEffects,
    private val terms: ConsumerTerms,
    private val clock: Clock,
) {
    /** One pass; returns how many contracts it started. */
    fun runOnce(): Int {
        val now = clock.instant()
        val firms = core.transactions.withoutFirm { contracts.firmsWithDueStarts(now) }
        return firms.sumOf { firm -> core.transactions.inFirm(firm) { contracts.dueStarts(firm, now).count { start(firm, it) } } }
    }

    private fun start(
        firm: UUID,
        contract: ConsumerContract,
    ): Boolean {
        val client = core.store.reader.find(RecordTables.CLIENT_GROUP, firm, contract.clientId)
        if (client == null || client.status == ClientGroupKind.FORMER) return false
        val row = core.store.reader.find(ProposalKind.table, firm, contract.proposalId) ?: return false
        val proposal = core.store.rows.toModel(row)
        val signedOn = LocalDate.ofInstant(contract.concludedAt, terms.zone)
        effects.begin(proposal, signedOn, LocalDate.ofInstant(contract.startsAt, terms.zone))
        contracts.markStarted(contract.proposalId, clock.instant())
        return true
    }
}
