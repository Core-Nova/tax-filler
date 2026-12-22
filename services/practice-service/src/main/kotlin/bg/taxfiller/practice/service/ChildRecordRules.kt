package bg.taxfiller.practice.service

import bg.taxfiller.practice.model.ContactKind
import bg.taxfiller.practice.model.EntityKind
import bg.taxfiller.practice.model.FactKind
import bg.taxfiller.practice.model.FeatureFlags
import bg.taxfiller.practice.model.PracticePermissions
import bg.taxfiller.practice.model.RecordChange
import bg.taxfiller.practice.model.RecordTables
import bg.taxfiller.practice.model.StoredRecord
import bg.taxfiller.practice.model.ValidationFailedException
import bg.taxfiller.practice.repository.RecordReader
import com.fasterxml.jackson.databind.JsonNode
import com.fasterxml.jackson.databind.node.ObjectNode
import java.time.Clock
import java.time.LocalDate
import java.time.ZoneOffset
import java.util.UUID

/** The `clientId` of [data] as a UUID, or null when it is missing or not one. */
internal fun clientIdIn(data: JsonNode): UUID? = uuidIn(data, NoRules.CLIENT_ID)

internal fun uuidIn(
    data: JsonNode,
    field: String,
): UUID? = data.path(field).takeIf { it.isTextual }?.let { runCatching { UUID.fromString(it.asText()) }.getOrNull() }

/**
 * Entities: of a client group the caller may write; never deleted while a contact role or a fact points at them. AF41: a
 * size class comes with the date it was determined for (`sizeClassAsOf`), and that date is not in the future.
 */
class EntityRules(
    private val clients: ClientReferences,
    private val reader: RecordReader,
    private val clock: Clock,
) : NoRules(EntityKind.type) {
    override fun prepare(draft: Draft): ObjectNode {
        val clientId = clientIdIn(draft.data)
        clients.requireSameClient(draft.before, clientId)
        clients.requireClient(draft.caller, clientId, PracticePermissions.CLIENT_WRITE)
        requireSizeClassDate(draft.data)
        return draft.data
    }

    /**
     * Class and date go together (400 `required` on the one missing). "Future" means after today everywhere on earth
     * (the latest offset), so a date entered just after midnight in the firm's own time zone is never refused.
     */
    private fun requireSizeClassDate(data: JsonNode) {
        val sizeClass = data.path(SIZE_CLASS).takeIf { it.isTextual }?.asText()
        val asOf =
            data
                .path(SIZE_CLASS_AS_OF)
                .takeIf { it.isTextual }
                ?.asText()
                ?.let(LocalDate::parse)
        when {
            sizeClass != null && asOf == null -> throw ValidationFailedException(SIZE_CLASS_AS_OF, "required")
            sizeClass == null && asOf != null -> throw ValidationFailedException(SIZE_CLASS, "required")
            asOf != null && asOf.isAfter(LocalDate.now(clock.withZone(ZoneOffset.MAX))) ->
                throw ValidationFailedException(SIZE_CLASS_AS_OF, "in_future")
        }
    }

    override fun deleteBlocker(record: StoredRecord): String? =
        when {
            reader.referencing(RecordTables.CONTACT, record.firmId, record.id) > 0 -> "has_contacts"
            reader.referencing(RecordTables.FACT, record.firmId, record.id) > 0 -> "has_facts"
            else -> null
        }

    private companion object {
        const val SIZE_CLASS = "sizeClass"
        const val SIZE_CLASS_AS_OF = "sizeClassAsOf"
    }
}

/**
 * Contacts: of a client group the caller may write; each role names an entity of that group or none (the whole group).
 * A contact who is deactivated or deleted loses their portal access in the same transaction.
 */
class ContactRules(
    private val clients: ClientReferences,
    private val portal: PortalAccessWriter,
    private val reader: RecordReader,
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

    /** A contact other records link to (AF39 related people) is deactivated, not deleted. */
    override fun deleteBlocker(record: StoredRecord): String? {
        val id = record.id.toString()
        val linked =
            reader.withField(RecordTables.RELATED_PERSON, record.firmId, "contactId", id).isNotEmpty() ||
                reader.withField(RecordTables.RELATED_PERSON, record.firmId, "relatedContactId", id).isNotEmpty()
        return if (linked) "has_related" else null
    }

    private companion object {
        const val ROLES = "roles"
        const val ENTITY_ID = "entityId"
    }
}

/** Pinned facts: of a client group the caller may write, optionally of one of its entities; `pinnedBy` is the pinner. */
class FactRules(
    private val clients: ClientReferences,
    private val reader: RecordReader,
    private val flags: FeatureFlags,
) : NoRules(FactKind.type) {
    override fun prepare(draft: Draft): ObjectNode {
        val clientId = clientIdIn(draft.data)
        clients.requireSameClient(draft.before, clientId)
        val client = clients.requireClient(draft.caller, clientId, PracticePermissions.CLIENT_WRITE)
        clients.requireEntity(draft.caller, client.id, uuidIn(draft.data, ENTITY_ID), ENTITY_ID)
        requireRoom(draft, client)
        val data = draft.data.deepCopy()
        val pinnedBy = draft.before?.data?.path(PINNED_BY) ?: pinner(draft)
        if (pinnedBy != null && !pinnedBy.isMissingNode) data.set<ObjectNode>(PINNED_BY, pinnedBy) else data.remove(PINNED_BY)
        return data
    }

    /** AF39 (flag `firm.crm`): at most [MAX_PINNED] facts are pinned on a client group (400 `limit_reached` on `text`). */
    private fun requireRoom(
        draft: Draft,
        client: StoredRecord,
    ) {
        val caller = draft.caller
        if (draft.before != null || !flags.enabled(FeatureFlags.CRM, caller.firmId.toString(), caller.principal.wsRoles)) return
        if (reader.byClients(RecordTables.FACT, caller.firmId, listOf(client.id)).size >= MAX_PINNED) {
            throw ValidationFailedException("text", "limit_reached")
        }
    }

    /** The caller's account id when it is a UUID (it always is for identity-service tokens). */
    private fun pinner(draft: Draft): JsonNode? =
        runCatching { UUID.fromString(draft.caller.sub) }
            .getOrNull()
            ?.let { draft.data.textNode(it.toString()) }

    companion object {
        /** How many facts one client group keeps pinned (the page shows them at the top, so few). */
        const val MAX_PINNED = 10
        private const val ENTITY_ID = "entityId"
        private const val PINNED_BY = "pinnedBy"
    }
}
