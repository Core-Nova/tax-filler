package bg.taxfiller.insights.service

import bg.taxfiller.messaging.ClientAccessChanged
import bg.taxfiller.messaging.PortalAccessChanged
import bg.taxfiller.records.AccessProjection
import bg.taxfiller.records.PortalGrant

/**
 * Keeps this service's copy of who may see what from practice-service's events: `client_access` (restricted clients
 * and their assigned members, which every count is filtered by) and `portal_access` (portal contacts' rights, kept so
 * the decision function refuses a contact exactly as the source services do). Each write replaces what the projection
 * held for the client or access, unless a newer event did, so a redelivery is harmless.
 */
class AccessEventsService(
    private val projection: AccessProjection,
    private val transactions: FirmTransactions,
) {
    fun clientAccessChanged(event: ClientAccessChanged) =
        transactions.inFirm(event.firmId) {
            projection.clientAccessChanged(event.firmId, event.clientId, event.restricted, event.memberIds.toSet(), event.occurredAt)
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
