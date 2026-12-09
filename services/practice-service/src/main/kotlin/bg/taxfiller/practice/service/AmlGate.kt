package bg.taxfiller.practice.service

import bg.taxfiller.messaging.AmlFileEvent
import bg.taxfiller.practice.model.Actor
import bg.taxfiller.practice.model.FeatureFlags
import bg.taxfiller.practice.repository.AmlClearances
import java.time.Clock
import java.util.UUID

/**
 * Whether a prospect must wait for its approved AML file before it becomes a client. Called inside the firm
 * transaction of the change that would activate it.
 */
fun interface AmlGate {
    /** True when [clientId] must wait (the wait is recorded, so the approval finishes the activation). */
    fun holds(
        firmId: UUID,
        clientId: UUID,
    ): Boolean

    companion object {
        val NONE = AmlGate { _, _ -> false }
    }
}

/**
 * [AmlGate] behind the flag `firm.aml_required` (targeting key the firm): off, nothing waits; on, a client group waits
 * until compliance-service approved an AML file of it (`client_aml_gate`, from `compliance.aml.approved.v1`).
 */
class FlaggedAmlGate(
    private val flags: FeatureFlags,
    private val clearances: AmlClearances,
    private val clock: Clock,
) : AmlGate {
    override fun holds(
        firmId: UUID,
        clientId: UUID,
    ): Boolean {
        if (!flags.enabled(FeatureFlags.AML_REQUIRED, firmId.toString(), emptySet())) return false
        if (clearances.approved(firmId, clientId)) return false
        clearances.markWaiting(firmId, clientId, clock.instant())
        return true
    }
}

/**
 * compliance-service approved an AML file: the group is cleared, and a prospect that waited for it (a signed proposal
 * or a started engagement) becomes a client now, by the system. A redelivery changes nothing more.
 */
class AmlApprovalService(
    private val clearances: AmlClearances,
    private val activation: ClientActivation,
    private val transactions: FirmTransactions,
    private val clock: Clock,
) {
    fun approved(event: AmlFileEvent) =
        transactions.inFirm(event.firmId) {
            val waited = clearances.recordApproval(event.firmId, event.clientId, event.amlFileId, clock.instant())
            if (waited) activation.activate(event.firmId, event.clientId, Actor.SYSTEM)
        }
}
