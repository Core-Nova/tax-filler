package bg.taxfiller.conversation.service

import bg.taxfiller.conversation.repository.AbsenceCoverStore
import bg.taxfiller.messaging.ClientAccessChanged
import bg.taxfiller.messaging.PortalAccessChanged
import bg.taxfiller.records.AccessProjection
import bg.taxfiller.records.PortalGrant

/**
 * Keeps this service's copy of who may see what from practice-service's events: `client_access` (restricted clients
 * and their assigned members) and `portal_access` (portal contacts' rights). Each write replaces what the projection
 * held for the client or access, unless a newer event did, so a redelivery is harmless. The client's lead (AF05) and backup (AF04) are kept too (`client_lead`).
 */
class AccessEventsService(
    private val projection: AccessProjection,
    private val transactions: FirmTransactions,
    private val leads: AbsenceCoverStore,
) {
    fun clientAccessChanged(event: ClientAccessChanged) =
        transactions.inFirm(event.firmId) {
            val current =
                projection.clientAccessChanged(event.firmId, event.clientId, event.restricted, event.memberIds.toSet(), event.occurredAt)
            if (current) leads.leadChanged(event.firmId, event.clientId, event.leadId, event.backupId)
        }

    fun portalAccessChanged(event: PortalAccessChanged) =
        transactions.inFirm(event.firmId) {
            val grant =
                PortalGrant(
                    event.portalAccessId,
                    event.clientId,
                    event.accountId,
                    event.rights.toSet(),
                    event.entityIds.toSet(),
                    event.active,
                )
            projection.portalAccessChanged(event.firmId, grant, event.occurredAt)
        }
}
