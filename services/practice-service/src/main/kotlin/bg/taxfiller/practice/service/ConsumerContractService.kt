package bg.taxfiller.practice.service

import bg.taxfiller.practice.model.AlreadySettledException
import bg.taxfiller.practice.model.Caller
import bg.taxfiller.practice.model.ConsumerContract
import bg.taxfiller.practice.model.ConsumerCopy
import bg.taxfiller.practice.model.ConsumerMath
import bg.taxfiller.practice.model.ConsumerTerms
import bg.taxfiller.practice.model.ConsumerView
import bg.taxfiller.practice.model.ConsumerWithdrawCommand
import bg.taxfiller.practice.model.ConsumerWithdrawal
import bg.taxfiller.practice.model.EngagementKind
import bg.taxfiller.practice.model.ProposalKind
import bg.taxfiller.practice.model.RecordTables
import bg.taxfiller.practice.model.StoredRecord
import bg.taxfiller.practice.model.ValidationFailedException
import bg.taxfiller.practice.model.WithdrawalPeriodOverException
import bg.taxfiller.practice.repository.ConsumerContractStore
import bg.taxfiller.practice.repository.ProposalFlow
import bg.taxfiller.records.HistoryKind
import bg.taxfiller.records.HistoryLine
import bg.taxfiller.records.RecordRef
import bg.taxfiller.web.NotFoundException
import java.math.BigDecimal
import java.time.Instant
import java.time.LocalDate
import java.util.UUID

/** What a consumer's contract needs besides the record core. */
data class ConsumerContractParts(
    val contracts: ConsumerContractStore,
    val information: ConsumerInformationService,
    val engagements: EngagementEvents,
    val notices: ConsumerNotices,
    val flow: ProposalFlow,
    val terms: ConsumerTerms,
)

/**
 * A private person's contract with the firm (V44; ЗЗП чл. 50, 52а, 55 `[verify]`), made when a proposal sent with consumer
 * information is signed. Without the two early-start statements it waits: no engagement is made and
 * `practice.proposal.signed.v1` is not published until the withdrawal period has ended ([ConsumerStarts]).
 *
 * Within the period the person withdraws online; the first statement stands. A contract that waited costs nothing. After an
 * early start each line costs what was done until then ([ConsumerSettlement]); its engagements end the same day, and for
 * a single piece of work the firm says once how much was done. This service takes no payment: it says what is owed, and
 * the firm pays back or credits the rest. These routes answer whatever `firm.proposals` says: a right given with a
 * contract does not end with a flag.
 */
class ConsumerContractService(
    private val core: RecordCore,
    private val parts: ConsumerContractParts,
) {
    private val store = core.store
    private val contracts = parts.contracts
    private val terms = parts.terms

    /** The contract of a consumer proposal signed at [at], with what the person was [shown] and stated. */
    fun conclude(
        proposal: StoredRecord,
        shown: ConsumerShown,
        at: Instant,
    ): ConsumerContract {
        val periodEnd = ConsumerMath.periodEnd(at, terms.withdrawalDays, terms.zone)
        val contract =
            ConsumerContract(
                proposalId = proposal.id,
                firmId = proposal.firmId,
                clientId = proposal.clientId,
                informationId = shown.information.id,
                concludedAt = at,
                withdrawalEndsAt = periodEnd,
                earlyStart = shown.earlyStart,
                startsAt = if (shown.earlyStart != null) at else periodEnd,
                startedAt = null,
                withdrawal = null,
            )
        contracts.add(contract)
        return contract
    }

    /**
     * Whether the work of the just signed [proposal] has to wait. A consumer proposal signed through the provider made no
     * statements, so its contract is made here and waits. One that asked for an early start waits too while the client is not
     * [cleared] (V47); the person is not told. Null when the proposal is no consumer's.
     */
    fun waitsAfterSigning(
        proposal: StoredRecord,
        at: Instant,
        cleared: Boolean,
    ): Boolean? {
        val information = parts.information.of(proposal) ?: return null
        val contract = contracts.find(proposal.id) ?: conclude(proposal, ConsumerShown(information, null), at)
        parts.notices.concluded(contract)
        if (contract.earlyStart == null || !cleared) return true
        contracts.markStarted(proposal.id, contract.startsAt)
        return false
    }

    /** The information and contract of [proposal] for its readers, or null when it is no consumer's. */
    fun viewOf(proposal: StoredRecord): ConsumerView? {
        val information = parts.information.of(proposal) ?: return null
        val contract = contracts.find(proposal.id)
        val open = contract != null && contract.withdrawal == null && core.clock.instant().isBefore(contract.withdrawalEndsAt)
        return ConsumerView(
            information = information,
            contract = contract,
            lastDay = contract?.let { ConsumerMath.lastDay(it.withdrawalEndsAt, terms.zone) },
            canWithdraw = open,
            mayHaveStarted = contract != null && !(contract.withdrawal?.receivedAt ?: core.clock.instant()).isBefore(contract.startsAt),
            refundBy = contract?.withdrawal?.let { LocalDate.ofInstant(it.receivedAt, terms.zone).plusDays(terms.refundDays) },
        )
    }

    /** The contract as a member of the firm reads it (`client.read` was decided before the handler); 404 when there is none. */
    fun forFirm(
        caller: Caller,
        proposalId: UUID,
    ): ConsumerView =
        core.transactions.inFirm(caller.firmId) {
            viewOf(proposal(caller, proposalId))?.takeIf { it.contract != null } ?: throw NotFoundException()
        }

    fun copy(
        caller: Caller,
        proposalId: UUID,
    ): ConsumerCopy =
        core.transactions.inFirm(caller.firmId) {
            val proposal = proposal(caller, proposalId)
            val view = viewOf(proposal)
            val contract = view?.contract ?: throw NotFoundException()
            val signer = parts.flow.acceptanceOf(proposalId)?.signerName
            ConsumerCopy(
                proposalId,
                ConsumerCopies.fileName(contract.concludedAt, terms.zone),
                ConsumerCopies.document(proposal, view, signer),
            )
        }

    /** The person's withdrawal; the same again answers the first, 409 `withdrawal_period_over` after the last day. */
    fun withdraw(
        caller: Caller,
        proposalId: UUID,
        command: ConsumerWithdrawCommand,
    ): ConsumerView =
        core.transactions.inFirm(caller.firmId) {
            val proposal = locked(caller, proposalId)
            val information = parts.information.of(proposal) ?: throw NotFoundException()
            val contract = contracts.forUpdate(proposalId) ?: throw NotFoundException()
            if (contract.withdrawal != null) return@inFirm viewOf(proposal)!!
            val now = core.clock.instant()
            if (!now.isBefore(contract.withdrawalEndsAt)) throw WithdrawalPeriodOverException()
            if (command.statementVersion != information.facts.withdrawalStatement.version) {
                throw ValidationFailedException("statementVersion", if (command.statementVersion == null) "required" else "unknown_version")
            }
            val name = nameIn(command.consumerName)
            val lines = ConsumerSettlement.at(information.facts.lines, contract, now, terms.zone)
            val settled = now.takeIf { ConsumerSettlement.complete(lines) }
            contracts.withdraw(proposalId, ConsumerWithdrawal(now, caller.sub, command.statementVersion, name, lines, settled))
            endEngagements(caller, proposal, now)
            val updated = mark(caller, proposal, now)
            parts.notices.withdrawn(contract, caller.sub, settled == null)
            viewOf(updated)!!
        }

    /** The firm says once, per single piece of work, how much of it was done before the withdrawal (0 to 100 percent). */
    fun settle(
        caller: Caller,
        proposalId: UUID,
        performed: Map<Int, BigDecimal>,
    ): ConsumerView =
        core.transactions.inFirm(caller.firmId) {
            val proposal = locked(caller, proposalId)
            val contract = contracts.forUpdate(proposalId) ?: throw NotFoundException()
            val withdrawal = contract.withdrawal ?: throw NotFoundException()
            if (withdrawal.settledAt != null) {
                if (ConsumerSettlement.saysTheSame(withdrawal.lines, performed)) return@inFirm viewOf(proposal)!!
                throw AlreadySettledException()
            }
            val lines = ConsumerSettlement.performed(withdrawal.lines, performed)
            contracts.settle(proposalId, lines, core.clock.instant(), caller.actorId)
            parts.notices.settled(contract, withdrawal.by)
            viewOf(proposal)!!
        }

    /** The engagements the contract made stop the day it is withdrawn from; one the firm already ended stays as it is. */
    private fun endEngagements(
        caller: Caller,
        proposal: StoredRecord,
        now: Instant,
    ) {
        val today = LocalDate.ofInstant(now, terms.zone)
        store.reader
            .withField(RecordTables.ENGAGEMENT, proposal.firmId, PROPOSAL_ID, proposal.id.toString())
            .map(store.rows::toModel)
            .filter { it.status == EngagementKind.ACTIVE }
            .forEach { engagement ->
                val end = maxOf(today, dateIn(engagement.data, ProposalRules.FROM) ?: today)
                val data = engagement.data.deepCopy().put(TO, end.toString())
                val ended = engagement.copy(version = engagement.version + 1, status = EngagementKind.ENDED, data = data, updatedAt = now)
                store.writer.update(RecordTables.ENGAGEMENT, store.rows.toRow(ended))
                val line = HistoryLine(now, caller.actorId, HistoryKind.TRANSITION, from = engagement.status, to = ended.status)
                store.activity.add(RecordRef(proposal.firmId, EngagementKind.type, engagement.id), line)
                parts.engagements.ended(null, ended, end)
            }
    }

    /** The signed proposal stays signed, for good; it says when the person withdrew. */
    private fun mark(
        caller: Caller,
        proposal: StoredRecord,
        now: Instant,
    ): StoredRecord {
        val data = proposal.data.deepCopy().put(ProposalKind.CONSUMER_WITHDRAWN_AT, now.toString())
        val updated = proposal.copy(version = proposal.version + 1, data = data, updatedAt = now)
        store.writer.update(ProposalKind.table, store.rows.toRow(updated))
        val line = HistoryLine(now, caller.actorId, HistoryKind.EDITED, changes = listOf(ProposalKind.CONSUMER_WITHDRAWN_AT))
        store.activity.add(RecordRef(proposal.firmId, ProposalKind.type, proposal.id), line)
        return updated
    }

    private fun nameIn(given: String?): String {
        val name = given.orEmpty().trim().replace(SPACES, " ")
        if (name.isEmpty()) throw ValidationFailedException(CONSUMER_NAME, "required")
        if (!name.matches(PERSON_NAME)) throw ValidationFailedException(CONSUMER_NAME, "invalid")
        return name
    }

    private fun proposal(
        caller: Caller,
        id: UUID,
    ): StoredRecord = store.reader.find(ProposalKind.table, caller.firmId, id)?.let(store.rows::toModel) ?: throw NotFoundException()

    private fun locked(
        caller: Caller,
        id: UUID,
    ): StoredRecord =
        store.reader.findForUpdate(ProposalKind.table, caller.firmId, id)?.let(store.rows::toModel) ?: throw NotFoundException()

    private companion object {
        const val PROPOSAL_ID = "proposalId"
        const val TO = "to"
        const val CONSUMER_NAME = "consumerName"
        val SPACES = Regex("\\s+")

        /** What billing-service takes in the same statement for a paid plan. */
        val PERSON_NAME = Regex("^\\p{L}[\\p{L}\\p{M} .'’\\-]{0,119}$")
    }
}
