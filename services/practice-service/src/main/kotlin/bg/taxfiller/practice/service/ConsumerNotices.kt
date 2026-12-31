package bg.taxfiller.practice.service

import bg.taxfiller.practice.model.ConsumerContract
import bg.taxfiller.practice.repository.PortalSigners
import bg.taxfiller.practice.repository.ProposalFlow

/**
 * The notices about a consumer's contract (V44): to the person the confirmation and the receipt of a withdrawal, to the
 * firm what it has to do. Ids only: the content waits behind the sign-in (`GET /v1/portal/proposals/{id}/contract`).
 */
class ConsumerNotices(
    private val notices: MemberNotices,
    private val flow: ProposalFlow,
    private val signers: PortalSigners,
) {
    /** To the account that accepted, or to every contact who may sign when the provider reported it. */
    fun concluded(contract: ConsumerContract) {
        val accepted = flow.acceptanceOf(contract.proposalId)?.signerId
        val people = accepted?.let(::listOf) ?: signers.signers(contract.firmId, contract.clientId)
        people.forEach { toContact(contract, it, CONFIRMED) }
        // with an early start work-service tells the firm of the signature when it makes the jobs
        if (contract.earlyStart == null) toFirm(contract, WAITING)
    }

    fun withdrawn(
        contract: ConsumerContract,
        accountId: String,
        firmMustSettle: Boolean,
    ) {
        toContact(contract, accountId, WITHDRAWAL_RECEIVED)
        toFirm(contract, if (firmMustSettle) WITHDRAWN_TO_SETTLE else WITHDRAWN)
    }

    fun settled(
        contract: ConsumerContract,
        accountId: String,
    ) = toContact(contract, accountId, SETTLED)

    private fun toContact(
        contract: ConsumerContract,
        accountId: String,
        key: String,
    ) = notices.tellContact(contract.firmId, contract.clientId, accountId, key, mapOf(PROPOSAL_ID to contract.proposalId))

    private fun toFirm(
        contract: ConsumerContract,
        key: String,
    ) = notices.tell(contract.firmId, contract.clientId, key, mapOf(PROPOSAL_ID to contract.proposalId))

    companion object {
        const val CONFIRMED = "practice.proposal.contract_confirmed"
        const val WITHDRAWAL_RECEIVED = "practice.proposal.withdrawal_received"
        const val SETTLED = "practice.proposal.withdrawal_settled"
        const val WAITING = "practice.proposal.consumer_accepted"
        const val WITHDRAWN = "practice.proposal.consumer_withdrawn"
        const val WITHDRAWN_TO_SETTLE = "practice.proposal.consumer_withdrawn_settle"
        private const val PROPOSAL_ID = "proposalId"
    }
}
