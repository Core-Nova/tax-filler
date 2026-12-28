package bg.taxfiller.practice.service

import bg.taxfiller.practice.event.PracticeEventRecorder
import bg.taxfiller.practice.model.ContactKind
import bg.taxfiller.practice.model.PortalAccessKind
import bg.taxfiller.practice.model.RecordChange
import bg.taxfiller.practice.model.RecordTables
import bg.taxfiller.practice.model.StoredRecord
import bg.taxfiller.records.AccessProjection
import bg.taxfiller.records.HistoryKind
import bg.taxfiller.records.HistoryLine
import bg.taxfiller.records.PortalGrant
import bg.taxfiller.records.RecordRef
import java.time.Clock
import java.util.UUID

/**
 * Tells everyone what a portal access allows now, in the transaction of the change: this service's `portal_access`
 * projection, so the decision function's `portalAccess` follows at once, and `practice.portal.access_changed.v1` for
 * the other services (identity-service takes the contact token away when it ended).
 */
class PortalAccessAnnouncer(
    private val projection: AccessProjection,
    private val events: PracticeEventRecorder,
) {
    fun changed(
        access: StoredRecord,
        actorId: String?,
    ) = announce(access, actorId, access.status)

    fun deleted(
        access: StoredRecord,
        actorId: String?,
    ) = announce(access, actorId, DELETED)

    private fun announce(
        access: StoredRecord,
        actorId: String?,
        status: String,
    ) {
        val data = access.data
        val grant =
            PortalGrant(
                accessId = access.id,
                clientId = access.clientId,
                accountSub = uuidIn(data, PortalAccessKind.ACCOUNT_ID)?.toString(),
                rights = data.path(RIGHTS).map { it.asText() }.toSet(),
                entityIds = data.path(ENTITY_IDS).map { UUID.fromString(it.asText()) }.toSet(),
                active = status == PortalAccessKind.ACTIVE,
            )
        projection.portalAccessChanged(access.firmId, grant, at = null)
        val origin = data.path(PortalAccessKind.ORIGIN).asText(PracticeEventRecorder.ORIGIN_INVITATION)
        events.portalAccessChanged(access.firmId, actorId, uuidIn(data, PortalAccessKind.CONTACT_ID)!!, grant, status, origin)
    }

    private companion object {
        const val DELETED = "deleted"
        const val ENTITY_IDS = "entityIds"
        const val RIGHTS = "rights"
    }
}

/**
 * Writes a change of a portal access that no member asked for on the access itself (the contact joined, or the contact
 * record ended): version, status, history line and announcement. Call inside a firm transaction with the row locked.
 */
class PortalAccessWriter(
    private val store: RecordStore,
    private val announcer: PortalAccessAnnouncer,
    private val clock: Clock,
) {
    /** The contact [userId] joined: the access becomes theirs and stops waiting for the invitation. */
    fun join(
        access: StoredRecord,
        userId: UUID,
    ) {
        val data = access.data.deepCopy().put(PortalAccessKind.ACCOUNT_ID, userId.toString())
        data.remove(PortalAccessKind.INVITATION_ID)
        val move = PortalAccessKind.automatic.move(access.status, PortalAccessKind.ACTIVE, Unit)
        write(access, access.copy(status = move.to, data = data), userId.toString())
    }

    /** A contact who is deactivated or deleted loses their portal access with it; back again, they are invited anew. */
    fun contactChanged(change: RecordChange) {
        val contact = change.before ?: return
        if (change.after?.status == ContactKind.initialStatus) return
        store.reader
            .withField(RecordTables.PORTAL_ACCESS, contact.firmId, PortalAccessKind.CONTACT_ID, contact.id.toString())
            .mapNotNull { store.reader.findForUpdate(RecordTables.PORTAL_ACCESS, contact.firmId, it.id) }
            .map(store.rows::toModel)
            .filter { it.status != PortalAccessKind.REMOVED }
            .forEach { access -> remove(access, change.caller.actorId) }
    }

    /** AF28: every portal access of a client group that became former is removed; returns how many. */
    fun clientLeft(
        firmId: UUID,
        clientId: UUID,
        actorId: String,
    ): Int {
        val open =
            store.reader
                .byClients(RecordTables.PORTAL_ACCESS, firmId, listOf(clientId))
                .mapNotNull { store.reader.findForUpdate(RecordTables.PORTAL_ACCESS, firmId, it.id) }
                .map(store.rows::toModel)
                .filter { it.status != PortalAccessKind.REMOVED }
        open.forEach { remove(it, actorId) }
        return open.size
    }

    private fun remove(
        access: StoredRecord,
        actorId: String,
    ) {
        val data = access.data.deepCopy()
        data.remove(PortalAccessKind.INVITATION_ID)
        val move = PortalAccessKind.automatic.move(access.status, PortalAccessKind.REMOVED, Unit)
        write(access, access.copy(status = move.to, data = data), actorId)
    }

    private fun write(
        before: StoredRecord,
        after: StoredRecord,
        actorId: String,
    ) {
        val now = clock.instant()
        val updated = after.copy(version = before.version + 1, updatedAt = now)
        store.writer.update(RecordTables.PORTAL_ACCESS, store.rows.toRow(updated))
        val line = HistoryLine(now, actorId, HistoryKind.TRANSITION, from = before.status, to = updated.status)
        store.activity.add(RecordRef(updated.firmId, PortalAccessKind.type, updated.id), line)
        announcer.changed(updated, actorId)
    }
}
