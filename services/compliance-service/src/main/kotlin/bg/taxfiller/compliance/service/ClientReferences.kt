package bg.taxfiller.compliance.service

import bg.taxfiller.compliance.entity.ClientStatusRow
import bg.taxfiller.compliance.model.Caller
import bg.taxfiller.compliance.model.RecordKind
import bg.taxfiller.compliance.model.StoredRecord
import bg.taxfiller.compliance.model.ValidationFailedException
import bg.taxfiller.compliance.repository.ClientStatusStore
import bg.taxfiller.security.authz.Decision
import bg.taxfiller.security.authz.DenyReason
import bg.taxfiller.security.authz.Permission
import bg.taxfiller.security.authz.Resource
import bg.taxfiller.security.authz.Subjects
import bg.taxfiller.web.ForbiddenException
import bg.taxfiller.web.authz.PermissionGuard
import java.util.UUID

/**
 * The client group a record names. Client groups live in practice-service; this service knows them only by id and by
 * its `client_access` projection. A create names its client in the body, so the check before the handler only saw
 * the caller's firm: here the client itself is decided, and a restricted client the caller may not see is the same
 * `validation_failed` on `clientId` as a missing one. The system (events, commands) is not decided.
 */
class ClientReferences(
    val guard: PermissionGuard,
    private val statuses: ClientStatusStore,
) {
    /** The status practice-service last reported for client group [clientId], or null when none was reported. */
    fun statusOf(
        firmId: UUID,
        clientId: UUID,
    ): ClientStatusRow? = statuses.find(firmId, clientId)

    /** Fails unless [caller] holds [permission] on client group [clientId] of their firm; [field] names it in the error. */
    fun requireClient(
        caller: Caller,
        clientId: UUID,
        permission: String,
        field: String = RecordRules.CLIENT_ID,
    ) {
        val principal = caller.principal ?: return
        val decision =
            guard.decide(Subjects.of(principal), listOf(Permission.fromKey(permission)!!), resourceOf(caller.firmId, clientId))
        if (decision is Decision.Deny) {
            if (decision.reason == DenyReason.NOT_FOUND) throw ValidationFailedException(field, "not_found")
            throw ForbiddenException(decision.reason.code)
        }
    }

    /** A record never moves to another client group. */
    fun requireSameClient(
        before: StoredRecord?,
        clientId: UUID?,
    ) {
        if (before != null && clientId != before.clientId) throw ValidationFailedException(RecordRules.CLIENT_ID, "immutable")
    }

    companion object {
        const val CLIENT_TYPE = "client"

        /** A client group as the decision function sees it (the resource of a create naming it). */
        fun resourceOf(
            firmId: UUID,
            clientId: UUID,
        ): Resource = Resource(CLIENT_TYPE, clientId.toString(), owner = null, firm = firmId.toString(), client = clientId.toString())

        /** [record] of [kind] as the decision function sees it; a record of no client group has no `client`. */
        fun resourceOf(
            kind: RecordKind,
            record: StoredRecord,
        ): Resource =
            Resource(
                kind.type,
                record.id.toString(),
                owner = null,
                firm = record.firmId.toString(),
                client = kind.clientOf(record)?.toString(),
            )
    }
}
