package bg.taxfiller.practice.service

import bg.taxfiller.messaging.AmlFileEvent
import bg.taxfiller.practice.model.Actor
import bg.taxfiller.practice.model.ClearanceRequiredException
import bg.taxfiller.practice.model.FeatureFlags
import bg.taxfiller.practice.repository.AmlClearances
import java.time.Clock
import java.util.UUID

/**
 * Whether the firm may work for a client group: with `firm.aml_required` on, only while compliance-service's last word is
 * an approved AML file (V47). Called inside the firm transaction. For members only: nothing a contact reads may show it.
 */
fun interface AmlGate {
    /** True when [clientId] must wait to become a client (the wait is recorded, so the approval finishes the activation). */
    fun holds(
        firmId: UUID,
        clientId: UUID,
    ): Boolean

    /** Whether work for [clientId] may start; records nothing. */
    fun cleared(
        firmId: UUID,
        clientId: UUID,
    ): Boolean = true

    /** 409 `clearance_required` (to a member) unless [cleared]. */
    fun requireCleared(
        firmId: UUID,
        clientId: UUID,
    ) {
        if (!cleared(firmId, clientId)) throw ClearanceRequiredException()
    }

    companion object {
        val NONE = AmlGate { _, _ -> false }
    }
}

/**
 * [AmlGate] behind the flag `firm.aml_required` (targeting key the firm): off, nothing waits; on, compliance-service's
 * latest event about the group decides (`client_aml_gate`): `compliance.aml.approved.v1` clears it,
 * `compliance.aml.clearance_ended.v1` ends that. A past approval alone never counts.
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
        if (cleared(firmId, clientId)) return false
        clearances.markWaiting(firmId, clientId, clock.instant())
        return true
    }

    override fun cleared(
        firmId: UUID,
        clientId: UUID,
    ): Boolean = !flags.enabled(FeatureFlags.AML_REQUIRED, firmId.toString(), emptySet()) || clearances.approved(firmId, clientId)
}

/**
 * What compliance-service says about a group's AML file. An approval clears it: a prospect that waited (a signed proposal)
 * becomes a client now, by the system, and then the work that waited starts ([WaitingWork]; one that fails is tried again
 * by the hourly run). The end of a clearance stops new work; what runs already goes on. The later event counts, whatever
 * order they come in; a redelivery changes nothing more.
 */
class AmlClearanceService(
    private val clearances: AmlClearances,
    private val activation: ClientActivation,
    private val transactions: FirmTransactions,
    private val work: WaitingWork,
) {
    fun approved(event: AmlFileEvent) {
        transactions.inFirm(event.firmId) {
            val waited = clearances.recordApproval(event.firmId, event.clientId, event.amlFileId, event.occurredAt)
            if (waited) activation.finishWaiting(event.firmId, event.clientId, Actor.SYSTEM)
        }
        work.startFor(event.firmId, event.clientId)
    }

    fun ended(event: AmlFileEvent) =
        transactions.inFirm(event.firmId) { clearances.recordEnd(event.firmId, event.clientId, event.occurredAt) }
}
