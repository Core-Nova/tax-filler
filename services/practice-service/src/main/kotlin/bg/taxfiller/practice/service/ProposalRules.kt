package bg.taxfiller.practice.service

import bg.taxfiller.practice.model.Caller
import bg.taxfiller.practice.model.PracticePermissions
import bg.taxfiller.practice.model.ProposalKind
import bg.taxfiller.practice.model.RecordTables
import bg.taxfiller.practice.model.StoredRecord
import bg.taxfiller.practice.model.TransitionContext
import bg.taxfiller.practice.model.ValidationFailedException
import bg.taxfiller.practice.repository.RecordReader
import bg.taxfiller.records.ActionKind
import bg.taxfiller.records.RecordAction
import bg.taxfiller.records.Transition
import com.fasterxml.jackson.databind.node.ObjectNode
import java.util.UUID

/**
 * Proposals: of a client group the caller may write proposals for, its entity and its signer (a contact of the same
 * group) optional while it is a draft. Each line names a service the catalogue offers, an entity of the group (or the
 * proposal's) and a fee in the currency of the year the line starts; `total` is the lines' sum when they share a
 * currency and none is per hour, employee, return or a percentage. A draft offers the `send` command; reopening a declined or withdrawn proposal clears `sentAt`.
 */
class ProposalRules(
    private val clients: ClientReferences,
    private val reader: RecordReader,
    private val catalogue: ServiceCatalogue,
    private val terms: FeeTermsRules,
) : NoRules(ProposalKind.type) {
    override fun prepare(draft: Draft): ObjectNode {
        val caller = draft.caller
        val clientId = clientIdIn(draft.data)
        clients.requireSameClient(draft.before, clientId)
        val client = clients.requireClient(caller, clientId, PracticePermissions.PROPOSAL_WRITE)
        clients.requireEntity(caller, client.id, uuidIn(draft.data, ENTITY_ID), ENTITY_ID)
        uuidIn(draft.data, RECIPIENT_ID)?.let { requireContact(caller.firmId, client.id, it) }
        val lines = draft.data.path(LINES)
        val before = draft.before?.data?.path(LINES)
        lines.forEachIndexed { i, line ->
            val field = "$LINES[$i]"
            catalogue.requireLive(caller.firmId, line.path(SERVICE_KEY).asText(), "$field.$SERVICE_KEY")
            clients.requireEntity(caller, client.id, uuidIn(line, ENTITY_ID), "$field.$ENTITY_ID")
            terms.check(caller, line, before?.path(i), dateIn(line, FROM), "$field.")
        }
        val data = draft.data.deepCopy()
        val total = FeeTerms.total(lines, data)
        if (total == null) data.remove(TOTAL) else data.set<ObjectNode>(TOTAL, total)
        return data
    }

    override fun commands(
        caller: Caller,
        record: StoredRecord,
    ): List<RecordAction> =
        if (record.status == ProposalKind.DRAFT && caller.may(PracticePermissions.PROPOSAL_WRITE)) {
            listOf(RecordAction(ProposalKind.SEND, ActionKind.COMMAND, ProposalKind.SENT, listOf(MESSAGE, CHANNEL)))
        } else {
            emptyList()
        }

    override fun moving(
        context: TransitionContext,
        move: Transition<TransitionContext>,
    ): ObjectNode {
        val data = context.record.data.deepCopy()
        if (move.to == ProposalKind.DRAFT) data.remove(listOf(SENT_AT, ProposalKind.CONSUMER_INFORMATION_ID))
        return data
    }

    /** The signer is a contact of the proposal's own client group. */
    private fun requireContact(
        firmId: UUID,
        clientId: UUID,
        contactId: UUID,
    ) {
        val contact = reader.find(RecordTables.CONTACT, firmId, contactId)
        if (contact == null || contact.clientId != clientId) throw ValidationFailedException(RECIPIENT_ID, "not_found")
    }

    companion object {
        const val ENTITY_ID = "entityId"
        const val RECIPIENT_ID = "recipientId"
        const val LINES = "lines"
        const val SERVICE_KEY = "serviceKey"
        const val FEE = "fee"
        const val FROM = "from"
        const val TOTAL = "total"
        const val SENT_AT = "sentAt"
        const val SIGNED_AT = "signedAt"
        const val LETTER = "letter"
        const val CONTENT_HASH = "contentHash"
        const val VALID_UNTIL = "validUntil"
        const val VIEWED_AT = "viewedAt"
        const val DECLINE_REASON = "declineReason"
        const val MESSAGE = "message"
        const val CHANNEL = "channel"
    }
}
