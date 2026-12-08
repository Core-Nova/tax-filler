package bg.taxfiller.practice.service

import bg.taxfiller.practice.client.SignatureProvider
import bg.taxfiller.practice.entity.SignatureRequestRow
import bg.taxfiller.practice.event.PracticeEventRecorder
import bg.taxfiller.practice.model.Caller
import bg.taxfiller.practice.model.ContactKind
import bg.taxfiller.practice.model.FieldProblem
import bg.taxfiller.practice.model.ProposalKind
import bg.taxfiller.practice.model.RecordTables
import bg.taxfiller.practice.model.RecordView
import bg.taxfiller.practice.model.SigningRequest
import bg.taxfiller.practice.model.StoredRecord
import bg.taxfiller.practice.model.ValidationFailedException
import bg.taxfiller.practice.repository.SignatureStore
import bg.taxfiller.records.HistoryKind
import bg.taxfiller.records.HistoryLine
import bg.taxfiller.records.IfMatch
import bg.taxfiller.records.RecordRef
import bg.taxfiller.web.NotFoundException
import java.util.UUID

/** `/send`: the version read, the cover text (to the provider only) and the channel (`portal` or `email`). */
data class SendCommand(
    val ifMatch: String?,
    val message: String?,
    val channel: String,
)

/**
 * Sends a draft proposal for e-signature: the version read, the client not former, a draft (else 409
 * `transition_not_allowed`), ready to sign (at least one line, every line with an entity, an active signer of the
 * client, else 400), then the provider's signing request, `sent` with `sentAt`, a history line and
 * `practice.proposal.sent.v1`, in one transaction. `proposal.write` was decided before the handler.
 */
class ProposalSendService(
    core: RecordCore,
    private val provider: SignatureProvider,
    private val signatures: SignatureStore,
    private val events: PracticeEventRecorder,
) {
    private val store = core.store
    private val transactions = core.transactions
    private val views = core.views
    private val clock = core.clock

    fun send(
        caller: Caller,
        id: UUID,
        command: SendCommand,
    ): RecordView =
        transactions.inFirm(caller.firmId) {
            val kind = ProposalKind
            val current = store.reader.findForUpdate(kind.table, caller.firmId, id)?.let(store.rows::toModel) ?: throw NotFoundException()
            IfMatch.require(command.ifMatch, current.version)
            views.requireMovable(kind, current)
            val move = kind.commands.move(current.status, ProposalKind.SENT, Unit)
            val recipient = requireReady(current)
            val ticket = provider.requestSignature(SigningRequest(caller.firmId, id, recipient, command.channel, command.message))
            val now = clock.instant()
            signatures.addRequest(SignatureRequestRow(UUID.randomUUID(), caller.firmId, id, ticket.provider, ticket.reference, now))
            val data = current.data.deepCopy().put(ProposalRules.SENT_AT, now.toString())
            val updated = current.copy(version = current.version + 1, status = move.to, data = data, updatedAt = now)
            store.writer.update(kind.table, store.rows.toRow(updated))
            val line = HistoryLine(now, caller.actorId, HistoryKind.TRANSITION, from = current.status, to = move.to)
            store.activity.add(RecordRef(caller.firmId, kind.type, id), line)
            events.proposalSent(caller.firmId, caller.actorId, id, current.clientId)
            views.view(kind, caller, updated)
        }

    /** The signer when [proposal] can be signed; 400 naming every missing part otherwise. */
    private fun requireReady(proposal: StoredRecord): UUID {
        val problems = mutableListOf<FieldProblem>()
        val lines = proposal.data.path(ProposalRules.LINES)
        if (lines.isEmpty) problems += FieldProblem(ProposalRules.LINES, "required")
        val proposalEntity = proposal.data.path(ProposalRules.ENTITY_ID).isTextual
        lines.forEachIndexed { i, line ->
            if (!proposalEntity && !line.path(ProposalRules.ENTITY_ID).isTextual) {
                problems += FieldProblem("${ProposalRules.LINES}[$i].${ProposalRules.ENTITY_ID}", "required")
            }
        }
        val recipient = uuidIn(proposal.data, ProposalRules.RECIPIENT_ID)
        recipientProblem(proposal, recipient)?.let { problems += FieldProblem(ProposalRules.RECIPIENT_ID, it) }
        if (problems.isNotEmpty()) throw ValidationFailedException(problems)
        return recipient!!
    }

    private fun recipientProblem(
        proposal: StoredRecord,
        recipient: UUID?,
    ): String? {
        if (recipient == null) return "required"
        val contact = store.reader.find(RecordTables.CONTACT, proposal.firmId, recipient)
        return when {
            contact == null || contact.clientId != proposal.clientId -> "not_found"
            contact.status != ContactKind.initialStatus -> "inactive"
            else -> null
        }
    }
}
