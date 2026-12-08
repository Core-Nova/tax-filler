package bg.taxfiller.practice.service

import bg.taxfiller.practice.event.PracticeEventRecorder
import bg.taxfiller.practice.model.ContactKind
import bg.taxfiller.practice.model.IntakeFormKind
import bg.taxfiller.practice.model.PortalAccessKind
import bg.taxfiller.practice.model.PracticePermissions
import bg.taxfiller.practice.model.RecordChange
import bg.taxfiller.practice.model.RecordTables
import bg.taxfiller.practice.model.TransitionContext
import bg.taxfiller.practice.model.ValidationFailedException
import bg.taxfiller.practice.repository.RecordReader
import bg.taxfiller.records.AccessProjection
import bg.taxfiller.records.DuplicateRecordException
import bg.taxfiller.records.PortalGrant
import bg.taxfiller.records.PortalRights
import bg.taxfiller.records.Transition
import com.fasterxml.jackson.databind.JsonNode
import com.fasterxml.jackson.databind.node.ObjectNode
import java.time.Clock
import java.util.UUID

/**
 * Intake forms: of a client group the caller may write. Each answer is a text (at most 2 000 characters), a number,
 * yes/no or empty. Sending sets `sentAt`, recalling clears it; submitting sets `submittedAt`, reopening clears it.
 */
class IntakeFormRules(
    private val clients: ClientReferences,
    private val clock: Clock,
) : NoRules(IntakeFormKind.type) {
    override fun prepare(draft: Draft): ObjectNode {
        val clientId = clientIdIn(draft.data)
        clients.requireSameClient(draft.before, clientId)
        clients.requireClient(draft.caller, clientId, PracticePermissions.CLIENT_WRITE)
        draft.data.path(ANSWERS).forEachIndexed { i, answer -> requireScalar(answer.path(ANSWER), "$ANSWERS[$i].$ANSWER") }
        return draft.data
    }

    override fun moving(
        context: TransitionContext,
        move: Transition<TransitionContext>,
    ): ObjectNode {
        val data = context.record.data.deepCopy()
        val now = clock.instant().toString()
        when (context.record.status to move.to) {
            IntakeFormKind.DRAFT to IntakeFormKind.SENT -> data.put(SENT_AT, now)
            IntakeFormKind.SENT to IntakeFormKind.DRAFT -> data.remove(SENT_AT)
            IntakeFormKind.SENT to IntakeFormKind.SUBMITTED -> data.put(SUBMITTED_AT, now)
            IntakeFormKind.SUBMITTED to IntakeFormKind.SENT -> data.remove(SUBMITTED_AT)
        }
        return data
    }

    private fun requireScalar(
        answer: JsonNode,
        field: String,
    ) {
        val ok = answer.isMissingNode || answer.isNull || answer.isNumber || answer.isBoolean || answer.isTextual
        if (!ok || (answer.isTextual && answer.asText().length > MAX_TEXT)) throw ValidationFailedException(field, "invalid")
    }

    private companion object {
        const val ANSWERS = "answers"
        const val ANSWER = "answer"
        const val SENT_AT = "sentAt"
        const val SUBMITTED_AT = "submittedAt"
        const val MAX_TEXT = 2000
    }
}

/** What a portal access change needs besides the record checks: the projection, the events and the time. */
data class PortalAccessEffects(
    val projection: AccessProjection,
    val events: PracticeEventRecorder,
    val clock: Clock,
)

/**
 * Portal access: one per contact (409 `duplicate`), an active contact of a client group the caller may write, with
 * entities of that group (none: all of it) and rights from `sign`, `pay`, `upload`, `approve`. The contact never
 * changes. `invitedAt` is set when invited (again); joining takes the identity account id (`accountId`, input or
 * already known). Every change updates this service's `portal_access` projection, so the decision function's
 * `portalAccess` follows at once, and announces `practice.portal.access_changed.v1` with the access's state.
 */
class PortalAccessRules(
    private val clients: ClientReferences,
    private val reader: RecordReader,
    effects: PortalAccessEffects,
) : NoRules(PortalAccessKind.type) {
    private val projection = effects.projection
    private val events = effects.events
    private val clock = effects.clock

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
        if (draft.before == null) data.put(INVITED_AT, clock.instant().toString())
        return data
    }

    override fun moving(
        context: TransitionContext,
        move: Transition<TransitionContext>,
    ): ObjectNode {
        val data = context.record.data.deepCopy()
        when (move.to) {
            PortalAccessKind.ACTIVE -> data.put(PortalAccessKind.ACCOUNT_ID, accountOf(context).toString())
            PortalAccessKind.INVITED -> data.put(INVITED_AT, clock.instant().toString())
        }
        return data
    }

    override fun saved(change: RecordChange) {
        val record = change.after ?: change.before ?: return
        val data = record.data
        val grant =
            PortalGrant(
                accessId = record.id,
                clientId = record.clientId,
                accountSub = data.path(PortalAccessKind.ACCOUNT_ID).takeIf { it.isTextual }?.asText(),
                rights = data.path(RIGHTS).map { it.asText() }.toSet(),
                entityIds = data.path(ENTITY_IDS).mapNotNull { uuidOrNull(it.asText()) }.toSet(),
                active = change.after?.status == PortalAccessKind.ACTIVE,
            )
        projection.portalAccessChanged(record.firmId, grant)
        events.portalAccessChanged(record.firmId, change.caller.actorId, UUID.fromString(data.path(CONTACT_ID).asText()), grant)
    }

    /** The contact is of the same client group, active when invited, the same on every edit, and has no other access. */
    private fun requireContact(
        draft: Draft,
        clientId: UUID,
    ) {
        val contactId = uuidIn(draft.data, CONTACT_ID)
        val before = draft.before
        if (before != null && contactId != uuidIn(before.data, CONTACT_ID)) throw ValidationFailedException(CONTACT_ID, "immutable")
        val contact = contactId?.let { reader.find(RecordTables.CONTACT, draft.caller.firmId, it) }
        if (contact == null || contact.clientId != clientId) throw ValidationFailedException(CONTACT_ID, "not_found")
        if (before == null && contact.status != CONTACT_ACTIVE) throw ValidationFailedException(CONTACT_ID, "inactive")
        val taken = reader.withField(RecordTables.PORTAL_ACCESS, draft.caller.firmId, CONTACT_ID, contactId.toString())
        if (taken.any { it.id != draft.id }) throw DuplicateRecordException()
    }

    /** The account the contact joined with: the move's `accountId`, or the one already known; 400 when neither is one. */
    private fun accountOf(context: TransitionContext): UUID {
        val given = context.input[PortalAccessKind.ACCOUNT_ID]
        if (given != null) {
            return (given as? String)?.let(::uuidOrNull) ?: throw ValidationFailedException(PortalAccessKind.ACCOUNT_ID, "invalid")
        }
        return uuidIn(context.record.data, PortalAccessKind.ACCOUNT_ID)
            ?: throw ValidationFailedException(PortalAccessKind.ACCOUNT_ID, "required")
    }

    private fun uuidOrNull(text: String): UUID? = runCatching { UUID.fromString(text) }.getOrNull()

    private companion object {
        const val CONTACT_ID = "contactId"
        const val ENTITY_IDS = "entityIds"
        const val RIGHTS = "rights"
        const val INVITED_AT = "invitedAt"
        val CONTACT_ACTIVE = ContactKind.initialStatus
    }
}
