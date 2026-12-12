package bg.taxfiller.practice.service

import bg.taxfiller.practice.model.ContactKind
import bg.taxfiller.practice.model.EntityKind
import bg.taxfiller.practice.model.FactKind
import bg.taxfiller.practice.model.PracticePermissions
import bg.taxfiller.practice.model.RecordChange
import bg.taxfiller.practice.model.RecordTables
import bg.taxfiller.practice.model.StoredRecord
import bg.taxfiller.practice.repository.RecordReader
import com.fasterxml.jackson.databind.JsonNode
import com.fasterxml.jackson.databind.node.ObjectNode
import java.util.UUID

/** The `clientId` of [data] as a UUID, or null when it is missing or not one. */
internal fun clientIdIn(data: JsonNode): UUID? = uuidIn(data, NoRules.CLIENT_ID)

internal fun uuidIn(
    data: JsonNode,
    field: String,
): UUID? = data.path(field).takeIf { it.isTextual }?.let { runCatching { UUID.fromString(it.asText()) }.getOrNull() }

/** Entities: of a client group the caller may write; never deleted while a contact role or a fact points at them. */
class EntityRules(
    private val clients: ClientReferences,
    private val reader: RecordReader,
) : NoRules(EntityKind.type) {
    override fun prepare(draft: Draft): ObjectNode {
        val clientId = clientIdIn(draft.data)
        clients.requireSameClient(draft.before, clientId)
        clients.requireClient(draft.caller, clientId, PracticePermissions.CLIENT_WRITE)
        return draft.data
    }

    override fun deleteBlocker(record: StoredRecord): String? =
        when {
            reader.referencing(RecordTables.CONTACT, record.firmId, record.id) > 0 -> "has_contacts"
            reader.referencing(RecordTables.FACT, record.firmId, record.id) > 0 -> "has_facts"
            else -> null
        }
}

/**
 * Contacts: of a client group the caller may write; each role names an entity of that group or none (the whole group).
 * A contact who is deactivated or deleted loses their portal access in the same transaction.
 */
class ContactRules(
    private val clients: ClientReferences,
    private val portal: PortalAccessWriter,
) : NoRules(ContactKind.type) {
    override fun prepare(draft: Draft): ObjectNode {
        val clientId = clientIdIn(draft.data)
        clients.requireSameClient(draft.before, clientId)
        val client = clients.requireClient(draft.caller, clientId, PracticePermissions.CLIENT_WRITE)
        draft.data.path(ROLES).forEachIndexed { i, role ->
            clients.requireEntity(draft.caller, client.id, uuidIn(role, ENTITY_ID), "$ROLES[$i].$ENTITY_ID")
        }
        return draft.data
    }

    override fun saved(change: RecordChange) = portal.contactChanged(change)

    private companion object {
        const val ROLES = "roles"
        const val ENTITY_ID = "entityId"
    }
}

/** Pinned facts: of a client group the caller may write, optionally of one of its entities; `pinnedBy` is the pinner. */
class FactRules(
    private val clients: ClientReferences,
) : NoRules(FactKind.type) {
    override fun prepare(draft: Draft): ObjectNode {
        val clientId = clientIdIn(draft.data)
        clients.requireSameClient(draft.before, clientId)
        val client = clients.requireClient(draft.caller, clientId, PracticePermissions.CLIENT_WRITE)
        clients.requireEntity(draft.caller, client.id, uuidIn(draft.data, ENTITY_ID), ENTITY_ID)
        val data = draft.data.deepCopy()
        val pinnedBy = draft.before?.data?.path(PINNED_BY) ?: pinner(draft)
        if (pinnedBy != null && !pinnedBy.isMissingNode) data.set<ObjectNode>(PINNED_BY, pinnedBy) else data.remove(PINNED_BY)
        return data
    }

    /** The caller's account id when it is a UUID (it always is for identity-service tokens). */
    private fun pinner(draft: Draft): JsonNode? =
        runCatching { UUID.fromString(draft.caller.sub) }
            .getOrNull()
            ?.let { draft.data.textNode(it.toString()) }

    private companion object {
        const val ENTITY_ID = "entityId"
        const val PINNED_BY = "pinnedBy"
    }
}
