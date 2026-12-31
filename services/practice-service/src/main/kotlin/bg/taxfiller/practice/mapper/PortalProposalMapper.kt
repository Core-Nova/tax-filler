package bg.taxfiller.practice.mapper

import bg.taxfiller.practice.dto.PortalProposalData
import bg.taxfiller.practice.dto.ProposalData
import bg.taxfiller.practice.model.PortalProposal
import com.fasterxml.jackson.databind.ObjectMapper

/** [PortalProposal] to what the portal reads: the proposal's own fields the client needs, none of the firm's internals. */
class PortalProposalMapper(
    private val json: ObjectMapper,
) {
    fun map(proposal: PortalProposal): PortalProposalData {
        val data = json.treeToValue(proposal.data, ProposalData::class.java)
        return PortalProposalData(
            id = proposal.id,
            clientId = proposal.clientId,
            status = proposal.status,
            title = data.title,
            letter = data.letter,
            validUntil = data.validUntil,
            lines = data.lines.orEmpty(),
            total = data.total,
            contentHash = data.contentHash,
            sentAt = data.sentAt,
            signedAt = data.signedAt,
            declineReason = data.declineReason,
            open = proposal.open,
            signerName = proposal.signerName,
            acceptedAt = proposal.acceptedAt,
            consumer = proposal.consumer?.let(ConsumerMapper::block),
        )
    }
}
