package bg.taxfiller.practice.service

import bg.taxfiller.practice.event.PracticeEventRecorder
import bg.taxfiller.practice.event.SearchDocFacts
import bg.taxfiller.practice.model.Actor
import bg.taxfiller.practice.model.Caller
import bg.taxfiller.practice.model.ClientGroupKind
import bg.taxfiller.practice.model.LeadKind
import bg.taxfiller.practice.model.PracticePermissions
import bg.taxfiller.practice.model.RecordChange
import bg.taxfiller.practice.model.RecordDataShape
import bg.taxfiller.practice.model.RecordTables
import bg.taxfiller.practice.model.RelatedPersonKind
import bg.taxfiller.practice.model.StoredRecord
import bg.taxfiller.practice.model.TransitionContext
import bg.taxfiller.practice.model.ValidationFailedException
import bg.taxfiller.practice.repository.RecordReader
import bg.taxfiller.records.AbsenceCover
import bg.taxfiller.records.AccessProjection
import bg.taxfiller.records.HistoryKind
import bg.taxfiller.records.HistoryLine
import bg.taxfiller.records.RecordRef
import bg.taxfiller.records.Transition
import com.fasterxml.jackson.databind.node.ObjectNode
import java.time.Clock
import java.util.UUID

/**
 * Makes the client group of a won lead (AF39) in the transaction of the win: a prospect with the lead's name, kind and
 * referral, written like any other client group (history line, search document). A signed proposal or an engagement
 * activates it later (`ClientActivation`); the lead keeps only the group's id. A lead whose client group exists already
 * (a public-page sign-up, AF56) makes none. Call inside a firm transaction.
 */
class LeadConversion(
    private val store: RecordStore,
    private val shape: RecordDataShape,
    private val events: PracticeEventRecorder,
    private val clock: Clock,
) {
    fun convert(
        caller: Caller,
        lead: StoredRecord,
    ) {
        val clientId = UUID.fromString(lead.data.path(LeadKind.CLIENT_ID).asText())
        if (store.reader.find(ClientGroupKind.table, lead.firmId, clientId) != null) return
        val data = lead.data.objectNode()
        data.put(NAME, lead.data.path(NAME).asText())
        data.put(KIND, lead.data.path(KIND).asText())
        data.put(SINCE, AbsenceCover.dayOf(clock.instant()).year)
        REFERRAL.forEach { field ->
            lead.data
                .path(field)
                .takeIf { it.isTextual }
                ?.let { data.set<ObjectNode>(field, it) }
        }
        val now = clock.instant()
        val record =
            StoredRecord(
                clientId,
                lead.firmId,
                clientId,
                1,
                ClientGroupKind.PROSPECT,
                shape.normalise(ClientGroupKind.type, data),
                now,
                now,
            )
        store.writer.insert(ClientGroupKind.table, store.rows.toRow(record))
        store.activity.add(RecordRef(lead.firmId, ClientGroupKind.type, clientId), HistoryLine(now, caller.actorId, HistoryKind.CREATED))
        val actor = Actor(caller.actorId, caller.actorId)
        events.searchDocUpserted(
            lead.firmId,
            actor.eventId,
            SearchDocFacts(ClientGroupKind.type, clientId, clientId, record.status, record.data.path(NAME).asText()),
        )
    }

    private companion object {
        const val NAME = "name"
        const val KIND = "kind"
        const val SINCE = "since"
        val REFERRAL = listOf("referralSource", "referralNote")
    }
}

/**
 * Leads (AF39): firm-wide prospects with a stage, an owner (an active member of the firm, 400 `not_member`) and a next
 * step. Losing asks for a reason from a fixed list (400 `invalid` on `lostReason`), resetting forgets it; winning
 * stores the id of the client group it makes ([LeadConversion]) and a won lead no longer moves. Nothing here is
 * announced as an event: names, contact details and notes stay in the record.
 */
class LeadRules(
    private val projection: AccessProjection,
    private val conversion: LeadConversion,
    private val closing: ProspectClosing? = null,
) : RecordRules {
    override val type = LeadKind.type

    override fun clientIdOf(draft: Draft): UUID = draft.id

    override fun prepare(draft: Draft): ObjectNode {
        val owner = draft.data.path(OWNER_ID).asText("")
        val known =
            draft.before
                ?.data
                ?.path(OWNER_ID)
                ?.asText("")
        if (owner.isNotBlank() && owner != known && !projection.isActiveMember(draft.caller.firmId, owner)) {
            throw ValidationFailedException(OWNER_ID, "not_member")
        }
        return draft.data
    }

    override fun moving(
        context: TransitionContext,
        move: Transition<TransitionContext>,
    ): ObjectNode {
        val data = context.record.data.deepCopy()
        when (move.to) {
            LeadKind.LOST -> data.put(LeadKind.LOST_REASON, lostReason(context.input))
            // AF56: a public-page lead already has its prospect client group; winning it keeps that one
            LeadKind.WON -> if (!data.path(LeadKind.CLIENT_ID).isTextual) data.put(LeadKind.CLIENT_ID, UUID.randomUUID().toString())
            LeadKind.NEW -> data.remove(LeadKind.LOST_REASON)
        }
        return data
    }

    override fun saved(change: RecordChange) {
        val after = change.after ?: return
        if (after.status == LeadKind.WON && change.before?.status != LeadKind.WON) conversion.convert(change.caller, after)
        // V47: a public-page lead has its prospect group already, which is closed and opened again with it
        val clientId = uuidIn(after.data, LeadKind.CLIENT_ID)
        if (clientId == null || change.before == null || change.before.status == after.status) return
        if (after.status == LeadKind.LOST) closing?.lost(after.firmId, clientId, change.caller.actor)
        if (change.before.status == LeadKind.LOST) closing?.reopened(after.firmId, clientId, change.caller.actor)
    }

    private fun lostReason(input: Map<String, Any?>): String {
        val reason = input[LeadKind.LOST_REASON] as? String ?: throw ValidationFailedException(LeadKind.LOST_REASON, "required")
        if (reason !in REASONS) throw ValidationFailedException(LeadKind.LOST_REASON, "invalid")
        return reason
    }

    private companion object {
        const val OWNER_ID = "ownerId"
        val REASONS = setOf("price", "competitor", "no_response", "not_a_fit", "other")
    }
}

/**
 * Links between people (AF39): of a client group the caller may write, optionally from one of its contacts, to exactly
 * one other client group or contact of another group that the caller may read. A group is not related to itself.
 */
class RelatedPersonRules(
    private val clients: ClientReferences,
    private val reader: RecordReader,
) : NoRules(RelatedPersonKind.type) {
    override fun prepare(draft: Draft): ObjectNode {
        val clientId = clientIdIn(draft.data)
        clients.requireSameClient(draft.before, clientId)
        val client = clients.requireClient(draft.caller, clientId, PracticePermissions.CLIENT_WRITE)
        val from = uuidIn(draft.data, CONTACT_ID)
        if (from != null && contactGroup(draft.caller, from) != client.id) throw ValidationFailedException(CONTACT_ID, "not_found")
        val group = uuidIn(draft.data, RELATED_CLIENT)
        val contact = uuidIn(draft.data, RELATED_CONTACT)
        if ((group == null) == (contact == null)) throw ValidationFailedException(RELATED_CLIENT, "exactly_one")
        when {
            group != null -> {
                if (group == client.id) throw ValidationFailedException(RELATED_CLIENT, "same_client")
                clients.requireClient(draft.caller, group, PracticePermissions.CLIENT_READ, RELATED_CLIENT)
            }
            contact != null -> {
                val owner = contactGroup(draft.caller, contact) ?: throw ValidationFailedException(RELATED_CONTACT, "not_found")
                clients.requireClient(draft.caller, owner, PracticePermissions.CLIENT_READ, RELATED_CONTACT)
            }
        }
        return draft.data
    }

    private fun contactGroup(
        caller: Caller,
        contactId: UUID,
    ): UUID? = reader.find(RecordTables.CONTACT, caller.firmId, contactId)?.clientId

    companion object {
        const val CONTACT_ID = "contactId"
        const val RELATED_CLIENT = "relatedClientId"
        const val RELATED_CONTACT = "relatedContactId"
    }
}
