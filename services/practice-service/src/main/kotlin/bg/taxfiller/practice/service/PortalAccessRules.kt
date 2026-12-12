package bg.taxfiller.practice.service

import bg.taxfiller.practice.model.Caller
import bg.taxfiller.practice.model.ContactKind
import bg.taxfiller.practice.model.PortalAccessKind
import bg.taxfiller.practice.model.PracticePermissions
import bg.taxfiller.practice.model.RecordChange
import bg.taxfiller.practice.model.RecordTables
import bg.taxfiller.practice.model.StoredRecord
import bg.taxfiller.practice.model.TransitionContext
import bg.taxfiller.practice.model.ValidationFailedException
import bg.taxfiller.practice.repository.RecordReader
import bg.taxfiller.records.ActionKind
import bg.taxfiller.records.DuplicateRecordException
import bg.taxfiller.records.PortalRights
import bg.taxfiller.records.RecordAction
import bg.taxfiller.records.Transition
import com.fasterxml.jackson.databind.node.ObjectNode
import java.time.Clock
import java.util.UUID

/**
 * Portal access: one per contact (409 `duplicate`), an active contact of a client group the caller may write, with
 * entities of that group (none: all of it) and rights from `sign`, `pay`, `upload`, `approve`. The contact never
 * changes. `invitedAt` is set when invited (again). Removing the access forgets the invitation it waited for, and
 * inviting again also the account: only a new acceptance links one ([PortalJoinService]). Every change is announced
 * ([PortalAccessAnnouncer]).
 */
class PortalAccessRules(
    private val clients: ClientReferences,
    private val reader: RecordReader,
    private val announcer: PortalAccessAnnouncer,
    private val clock: Clock,
) : NoRules(PortalAccessKind.type) {
    override fun prepare(draft: Draft): ObjectNode {
        val caller = draft.caller
        val clientId = clientIdIn(draft.data)
        clients.requireSameClient(draft.before, clientId)
        val client = clients.requireClient(caller, clientId, PracticePermissions.CLIENT_WRITE)
        requireContact(draft, client.id)
        val data = draft.data.deepCopy()
        val entities = data.path(ENTITY_IDS).map { it.asText() }.distinct()
        entities.forEachIndexed { i, id -> clients.requireEntity(caller, client.id, uuidOrNull(id), "$ENTITY_IDS[$i]") }
        data.putArray(ENTITY_IDS).apply { entities.sorted().forEach { add(it) } }
        val rights = data.path(RIGHTS).map { it.asText() }
        rights.forEachIndexed { i, right -> if (right !in PortalRights.RIGHTS) throw ValidationFailedException("$RIGHTS[$i]", "invalid") }
        data.putArray(RIGHTS).apply { rights.distinct().sorted().forEach { add(it) } }
        if (draft.before == null) data.put(PortalAccessKind.INVITED_AT, clock.instant().toString())
        return data
    }

    override fun commands(
        caller: Caller,
        record: StoredRecord,
    ): List<RecordAction> =
        if (record.status == PortalAccessKind.INVITED && caller.may(PracticePermissions.CLIENT_WRITE)) {
            listOf(RecordAction(PortalAccessKind.INVITE, ActionKind.COMMAND))
        } else {
            emptyList()
        }

    override fun moving(
        context: TransitionContext,
        move: Transition<TransitionContext>,
    ): ObjectNode {
        val data = context.record.data.deepCopy()
        data.remove(PortalAccessKind.INVITATION_ID)
        if (move.to == PortalAccessKind.INVITED) {
            data.remove(PortalAccessKind.ACCOUNT_ID)
            data.put(PortalAccessKind.INVITED_AT, clock.instant().toString())
        }
        return data
    }

    override fun saved(change: RecordChange) {
        val after = change.after
        when {
            after != null -> announcer.changed(after, change.caller.actorId)
            else -> change.before?.let { announcer.deleted(it, change.caller.actorId) }
        }
    }

    /** The contact is of the same client group, active when invited, the same on every edit, and has no other access. */
    private fun requireContact(
        draft: Draft,
        clientId: UUID,
    ) {
        val contactId = uuidIn(draft.data, PortalAccessKind.CONTACT_ID)
        val before = draft.before
        if (before != null && contactId != uuidIn(before.data, PortalAccessKind.CONTACT_ID)) refuseContact("immutable")
        val contact = contactId?.let { reader.find(RecordTables.CONTACT, draft.caller.firmId, it) }
        if (contact == null || contact.clientId != clientId) refuseContact("not_found")
        if (before == null && contact.status != ContactKind.initialStatus) refuseContact("inactive")
        val taken =
            reader.withField(RecordTables.PORTAL_ACCESS, draft.caller.firmId, PortalAccessKind.CONTACT_ID, contactId.toString())
        if (taken.any { it.id != draft.id }) throw DuplicateRecordException()
    }

    private fun refuseContact(code: String): Nothing = throw ValidationFailedException(PortalAccessKind.CONTACT_ID, code)

    private fun uuidOrNull(text: String): UUID? = runCatching { UUID.fromString(text) }.getOrNull()

    private companion object {
        const val ENTITY_IDS = "entityIds"
        const val RIGHTS = "rights"
    }
}
