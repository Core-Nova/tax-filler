package bg.taxfiller.work.service

import bg.taxfiller.messaging.ClientAccessChanged
import bg.taxfiller.messaging.PortalAccessChanged
import bg.taxfiller.records.AccessProjection
import bg.taxfiller.records.PortalGrant
import bg.taxfiller.work.model.ClientTeam
import bg.taxfiller.work.repository.BookingStore

/**
 * Keeps this service's copy of who may see what from practice-service's events: `client_access` (restricted clients
 * and their assigned members) and `portal_access` (portal contacts' rights). Each write replaces what the projection
 * held for the client or access, unless a newer event did, so a redelivery is harmless. The client's team (lead, backup and assigned members) is kept
 * too for the booking link (AF17, `client_team`).
 */
class AccessEventsService(
    private val projection: AccessProjection,
    private val transactions: FirmTransactions,
    private val teams: BookingStore? = null,
) {
    fun clientAccessChanged(event: ClientAccessChanged) =
        transactions.inFirm(event.firmId) {
            val current =
                projection.clientAccessChanged(event.firmId, event.clientId, event.restricted, event.memberIds.toSet(), event.occurredAt)
            if (current) teams?.saveTeam(event.firmId, event.clientId, ClientTeam(event.leadId, event.backupId, event.memberIds.toSet()))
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
