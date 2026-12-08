package bg.taxfiller.practice.service

import bg.taxfiller.practice.mapper.RecordRowMapper
import bg.taxfiller.practice.model.Caller
import bg.taxfiller.practice.model.ClientGroupKind
import bg.taxfiller.practice.model.RecordKind
import bg.taxfiller.practice.model.RecordTables
import bg.taxfiller.practice.model.StoredRecord
import bg.taxfiller.practice.model.ValidationFailedException
import bg.taxfiller.practice.repository.RecordReader
import bg.taxfiller.records.LockReason
import bg.taxfiller.records.RecordLockedException
import bg.taxfiller.security.authz.Decision
import bg.taxfiller.security.authz.DenyReason
import bg.taxfiller.security.authz.Permission
import bg.taxfiller.security.authz.Resource
import bg.taxfiller.security.authz.Subjects
import bg.taxfiller.web.ForbiddenException
import bg.taxfiller.web.authz.PermissionGuard
import java.util.UUID

/**
 * The client group and entities a record points at. A create names its client in the body, so the check before the
 * handler only saw the caller's firm: here the client itself is decided, and a client that does not exist or that the
 * caller may not see (restricted) is the same `validation_failed` on `clientId`. Call inside a firm transaction.
 */
class ClientReferences(
    private val reader: RecordReader,
    private val rows: RecordRowMapper,
    private val guard: PermissionGuard,
) {
    /**
     * The client group [clientId] when [caller] holds [permission] on it and it is not former (locked). [field] names
     * the request field that led to it in the error (`clientId`, or `entityId` for an engagement).
     */
    fun requireClient(
        caller: Caller,
        clientId: UUID?,
        permission: String,
        field: String = CLIENT_ID,
    ): StoredRecord {
        val client = clientId?.let { reader.find(RecordTables.CLIENT_GROUP, caller.firmId, it) } ?: throw unknown(field)
        val decision =
            guard.decide(Subjects.of(caller.principal), listOf(Permission.fromKey(permission)!!), resourceOf(client.firmId, client.id))
        if (decision is Decision.Deny) {
            throw if (decision.reason == DenyReason.NOT_FOUND) unknown(field) else ForbiddenException(decision.reason.code)
        }
        if (client.status == ClientGroupKind.FORMER) throw RecordLockedException(LockReason.CLIENT_FORMER)
        return rows.toModel(client)
    }

    /** Fails when [entityId] is not an entity of [clientId]; [field] names the field in the error. */
    fun requireEntity(
        caller: Caller,
        clientId: UUID,
        entityId: UUID?,
        field: String,
    ) {
        if (entityId == null) return
        val entity = reader.find(RecordTables.ENTITY, caller.firmId, entityId)
        if (entity == null || entity.clientId != clientId) throw unknown(field)
    }

    /** A record never moves to another client group. */
    fun requireSameClient(
        before: StoredRecord?,
        clientId: UUID?,
    ) {
        if (before != null && clientId != before.clientId) throw ValidationFailedException(CLIENT_ID, "immutable")
    }

    private fun unknown(field: String) = ValidationFailedException(field, "not_found")

    companion object {
        const val CLIENT_ID = "clientId"

        /** A practice record as the decision function sees it: firm-owned, of one client group. */
        fun resourceOf(
            firmId: UUID,
            clientId: UUID,
            type: String = ClientGroupKind.type,
            id: UUID = clientId,
        ): Resource = Resource(type, id.toString(), owner = null, firm = firmId.toString(), client = clientId.toString())

        /**
         * [record] of [kind] as the decision function sees it; a record of no client group (a service, a member's KEP)
         * has no `client`.
         */
        fun resourceOf(
            kind: RecordKind,
            record: StoredRecord,
        ): Resource {
            val clientId =
                kind.clientOf(record) ?: return Resource(kind.type, record.id.toString(), owner = null, firm = record.firmId.toString())
            return resourceOf(record.firmId, clientId, kind.type, record.id)
        }
    }
}
