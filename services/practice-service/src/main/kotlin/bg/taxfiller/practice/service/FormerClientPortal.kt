package bg.taxfiller.practice.service

import bg.taxfiller.practice.model.ClientGroupKind
import bg.taxfiller.practice.model.FeatureFlags
import bg.taxfiller.practice.model.RecordChange

/**
 * Offboarding (AF28, flag `firm.data_protection`, targeting key the firm): when a client group becomes former (the
 * `handover` move), every portal access of it is removed in the same transaction, so the client's contacts lose the
 * portal at once and `practice.portal.access_changed.v1` tells the other services. Off, a handover leaves portal access
 * as it was (the behaviour before). Taking a client back does not restore access: the firm invites the contacts again.
 */
class FormerClientPortal(
    private val flags: FeatureFlags,
    private val portal: PortalAccessWriter,
) {
    fun statusChanged(change: RecordChange) {
        val after = change.after ?: return
        if (after.status != ClientGroupKind.FORMER || change.before?.status == ClientGroupKind.FORMER) return
        if (!flags.enabled(FeatureFlags.DATA_PROTECTION, after.firmId.toString(), emptySet())) return
        portal.clientLeft(after.firmId, after.id, change.caller.actorId)
    }
}
