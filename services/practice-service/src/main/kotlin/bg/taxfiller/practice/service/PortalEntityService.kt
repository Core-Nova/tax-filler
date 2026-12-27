package bg.taxfiller.practice.service

import bg.taxfiller.practice.model.Caller
import bg.taxfiller.practice.model.PortalAccessKind
import bg.taxfiller.practice.model.RecordTables
import bg.taxfiller.practice.model.StoredRecord
import java.util.UUID

/**
 * The entities of a client group for its portal contact: those the contact's active accesses name, or all of them when
 * an access names none. The right to read the client group was decided before the handler; a contact without an active
 * access here gets nothing.
 */
class PortalEntityService(
    private val core: RecordCore,
) {
    fun listFor(
        caller: Caller,
        clientId: UUID,
    ): List<StoredRecord> =
        core.transactions.inFirm(caller.firmId) {
            val named = of(RecordTables.PORTAL_ACCESS, caller, clientId).filter { isOpenFor(it, caller) }.map(::entityIds)
            val all = named.any { it.isEmpty() }
            val allowed = named.flatten().toSet()
            of(RecordTables.ENTITY, caller, clientId)
                .filter { all || it.id in allowed }
                .sortedWith(compareBy(StoredRecord::createdAt, StoredRecord::id))
        }

    private fun of(
        table: String,
        caller: Caller,
        clientId: UUID,
    ): List<StoredRecord> =
        core.store.reader
            .byClients(table, caller.firmId, listOf(clientId))
            .map(core.store.rows::toModel)

    private fun isOpenFor(
        access: StoredRecord,
        caller: Caller,
    ): Boolean = access.status == PortalAccessKind.ACTIVE && access.data.path(PortalAccessKind.ACCOUNT_ID).asText() == caller.sub

    private fun entityIds(access: StoredRecord): List<UUID> = access.data.path(ENTITY_IDS).map { UUID.fromString(it.asText()) }

    private companion object {
        const val ENTITY_IDS = "entityIds"
    }
}
