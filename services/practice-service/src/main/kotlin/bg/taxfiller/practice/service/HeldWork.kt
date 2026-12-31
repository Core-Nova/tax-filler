package bg.taxfiller.practice.service

import bg.taxfiller.practice.model.StoredRecord
import bg.taxfiller.practice.repository.HeldStart
import bg.taxfiller.practice.repository.HeldStarts
import java.time.Instant

/**
 * The second line of the AML gate (V47): a proposal signed while the client is not cleared (the check was rejected after it
 * was sent) is signed, but its work waits. Members are told that it waits, never why in a way a client could read; nothing
 * is sent to the client and nothing they read shows it.
 */
class HeldWork(
    private val gate: AmlGate,
    private val held: HeldStarts,
    private val notices: MemberNotices,
) {
    fun cleared(proposal: StoredRecord): Boolean = gate.cleared(proposal.firmId, proposal.clientId)

    fun hold(
        proposal: StoredRecord,
        signedAt: Instant,
    ) = held.add(HeldStart(proposal.id, proposal.firmId, proposal.clientId, signedAt))

    fun tellFirm(proposal: StoredRecord) = notices.tell(proposal.firmId, proposal.clientId, WAITING, mapOf("proposalId" to proposal.id))

    companion object {
        const val WAITING = "practice.proposal.start_held"
    }
}
