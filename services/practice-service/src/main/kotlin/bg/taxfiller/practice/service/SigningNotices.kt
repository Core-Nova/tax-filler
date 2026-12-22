package bg.taxfiller.practice.service

import bg.taxfiller.messaging.RecipientAudience
import bg.taxfiller.practice.event.PracticeEventRecorder
import bg.taxfiller.practice.model.FeatureFlags
import bg.taxfiller.practice.repository.PortalSigners
import java.util.UUID

/**
 * AF59 (flag `portal.journey`): a proposal or a power of attorney sent to a client group is announced to its portal
 * contacts who may sign (`notify.requested` key `practice.proposal.to_sign`, audience contact), in the transaction of the
 * send. Refs are ids only: `proposalId` or `poaId` (with the `proposalId` it came with, when any) and `clientId`. Off, or with nobody who may sign, nothing is sent.
 */
class SigningNotices(
    private val signers: PortalSigners,
    private val events: PracticeEventRecorder,
    private val flags: FeatureFlags,
) {
    fun proposalSent(
        firmId: UUID,
        clientId: UUID,
        proposalId: UUID,
    ) = toSign(firmId, clientId, mapOf(PROPOSAL_ID to proposalId))

    /**
     * A power of attorney sent for signature; [proposalId] is the proposal it was drafted with (the individual proposal),
     * also named so the catalogue's link (`/portal/proposals/{proposalId}`) leads her to it.
     */
    fun poaSent(
        firmId: UUID,
        clientId: UUID,
        poaId: UUID,
        proposalId: UUID?,
    ) = toSign(firmId, clientId, listOfNotNull(POA_ID to poaId, proposalId?.let { PROPOSAL_ID to it }).toMap())

    private fun toSign(
        firmId: UUID,
        clientId: UUID,
        ids: Map<String, UUID>,
    ) {
        if (!flags.enabled(FeatureFlags.JOURNEY, firmId.toString(), emptySet())) return
        val accounts = signers.signers(firmId, clientId)
        if (accounts.isEmpty()) return
        val refs = ids.mapValues { it.value.toString() } + (CLIENT_ID to clientId.toString())
        events.notifyRequested(firmId, KEY, accounts, refs, RecipientAudience.CONTACT)
    }

    companion object {
        /** The catalogue key (notification-service, audience contact). */
        const val KEY = "practice.proposal.to_sign"
        private const val PROPOSAL_ID = "proposalId"
        private const val POA_ID = "poaId"
        private const val CLIENT_ID = "clientId"
    }
}
