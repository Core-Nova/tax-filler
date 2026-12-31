package bg.taxfiller.practice.service

import bg.taxfiller.practice.model.ClientGroupKind
import bg.taxfiller.practice.model.ConsumerTerms
import bg.taxfiller.practice.model.ProposalKind
import bg.taxfiller.practice.model.RecordTables
import bg.taxfiller.practice.model.StoredRecord
import bg.taxfiller.practice.repository.ConsumerContractStore
import bg.taxfiller.practice.repository.HeldStarts
import java.time.LocalDate
import java.util.UUID

/** What starting signed work that waited needs: the records, what a signature sets off and the AML gate. */
data class StartParts(
    val core: RecordCore,
    val effects: SigningEffects,
    val gate: AmlGate,
) {
    /** The signed proposal when work for its client may start: the group is not left or closed, and is cleared. */
    fun startable(
        firmId: UUID,
        clientId: UUID,
        proposalId: UUID,
    ): StoredRecord? {
        val client = core.store.reader.find(RecordTables.CLIENT_GROUP, firmId, clientId) ?: return null
        if (client.status in STOPPED || !gate.cleared(firmId, clientId)) return null
        return core.store.reader
            .find(ProposalKind.table, firmId, proposalId)
            ?.let(core.store.rows::toModel)
    }

    private companion object {
        val STOPPED = setOf(ClientGroupKind.FORMER, ClientGroupKind.LOST)
    }
}

/**
 * A private person's contracts (V44): makes the engagements once the withdrawal period has ended, none starting before
 * that day, or, after an early start that waited for the AML clearance, none before the clearance. Runs whatever the
 * flags say (the contract was made while they were on) and once per contract (`started_at`).
 */
class ConsumerStarts(
    private val parts: StartParts,
    private val contracts: ConsumerContractStore,
    private val terms: ConsumerTerms,
) : WaitingStarts {
    private val clock = parts.core.clock

    override fun firms(): List<UUID> = contracts.firmsWithDueStarts(clock.instant())

    override fun due(
        firmId: UUID,
        clientId: UUID?,
    ): List<UUID> = contracts.dueStarts(firmId, clientId, clock.instant())

    override fun start(
        firmId: UUID,
        proposalId: UUID,
    ): Boolean {
        val contract = contracts.forUpdate(proposalId)?.takeIf { it.startedAt == null && it.withdrawal == null } ?: return false
        val now = clock.instant()
        if (now.isBefore(contract.startsAt)) return false
        val proposal = parts.startable(firmId, contract.clientId, proposalId) ?: return false
        val notBefore = if (contract.earlyStart == null) contract.startsAt else now
        parts.effects.begin(proposal, LocalDate.ofInstant(contract.concludedAt, terms.zone), LocalDate.ofInstant(notBefore, terms.zone))
        contracts.markStarted(proposalId, now)
        return true
    }
}

/** Every other client's signed proposals that waited for the AML clearance (V47); none of their work starts before it. */
class ClearedStarts(
    private val parts: StartParts,
    private val held: HeldStarts,
    private val terms: ConsumerTerms,
) : WaitingStarts {
    override fun firms(): List<UUID> = held.firmsWaiting()

    override fun due(
        firmId: UUID,
        clientId: UUID?,
    ): List<UUID> = held.waiting(firmId, clientId)

    override fun start(
        firmId: UUID,
        proposalId: UUID,
    ): Boolean {
        val start = held.forUpdate(proposalId) ?: return false
        val proposal = parts.startable(firmId, start.clientId, proposalId) ?: return false
        val now = parts.core.clock.instant()
        parts.effects.begin(proposal, LocalDate.ofInstant(start.signedAt, terms.zone), LocalDate.ofInstant(now, terms.zone))
        held.release(proposalId, now)
        return true
    }
}
