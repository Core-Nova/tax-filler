package bg.taxfiller.practice.service

import bg.taxfiller.practice.model.Caller
import bg.taxfiller.practice.model.FeatureFlags
import bg.taxfiller.practice.model.FeeLetter
import bg.taxfiller.practice.repository.FeeLetterRepository
import bg.taxfiller.web.NotFoundException
import java.util.UUID

/**
 * Reads of fee-change letters (AF36, flag `firm.proposals`; off: 404). The firm side reads the newest letter of a
 * proposal, draft or sent; the portal side only sent letters of proposals the client may see. The rights were decided
 * before the handler on the proposal or the client group, so a restricted client is 404 to a member without access.
 */
class FeeLetterReadService(
    private val core: RecordCore,
    private val letters: FeeLetterRepository,
    private val flags: FeatureFlags,
    private val portalProposals: ProposalAcceptanceService,
) {
    fun ofProposal(
        caller: Caller,
        proposalId: UUID,
    ): FeeLetter =
        core.transactions.inFirm(caller.firmId) {
            requireOn(caller)
            letters.latestOf(caller.firmId, proposalId) ?: throw NotFoundException()
        }

    fun portalOfProposal(
        caller: Caller,
        proposalId: UUID,
    ): FeeLetter =
        core.transactions.inFirm(caller.firmId) {
            requireOn(caller)
            portalProposals.requireVisible(caller, proposalId)
            letters.latestSentOf(caller.firmId, proposalId) ?: throw NotFoundException()
        }

    fun portalOfClient(
        caller: Caller,
        clientId: UUID,
    ): List<FeeLetter> =
        core.transactions.inFirm(caller.firmId) {
            requireOn(caller)
            val visible = portalProposals.listFor(caller, clientId).map { it.id }.toSet()
            letters.sentOfClient(caller.firmId, clientId).filter { it.proposalId in visible }
        }

    private fun requireOn(caller: Caller) {
        if (!flags.enabled(FeatureFlags.PROPOSALS, caller.firmId.toString(), emptySet())) throw NotFoundException()
    }
}
