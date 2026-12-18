package bg.taxfiller.practice.service

import bg.taxfiller.practice.client.SignatureProvider
import bg.taxfiller.practice.entity.SignatureEventRow
import bg.taxfiller.practice.event.PracticeEventRecorder
import bg.taxfiller.practice.model.Actor
import bg.taxfiller.practice.model.CallbackReader
import bg.taxfiller.practice.model.FeatureFlags
import bg.taxfiller.practice.model.InvalidSignatureException
import bg.taxfiller.practice.model.ProposalKind
import bg.taxfiller.practice.model.SignOutcome
import bg.taxfiller.practice.model.StoredRecord
import bg.taxfiller.practice.repository.SignatureStore
import bg.taxfiller.records.HistoryKind
import bg.taxfiller.records.HistoryLine
import bg.taxfiller.records.RecordRef
import bg.taxfiller.web.NotFoundException
import java.time.LocalDate
import java.util.UUID

/** What the provider's callback brings with it: the raw body (its signature covers exactly these bytes) and the signature. */
class SignCallbackCommand(
    val proposalId: UUID,
    val body: ByteArray,
    val signature: String?,
)

/** The provider side of signing: who verifies callbacks, how a body is read, which events were already applied. */
data class SignatureInbox(
    val provider: SignatureProvider,
    val reader: CallbackReader,
    val signatures: SignatureStore,
)

/** The services a signature sets off: the engagements of the proposal and the prospect becoming a client. */
data class SigningEffects(
    val engagements: EngagementFactory,
    val activation: ClientActivation,
    val events: PracticeEventRecorder,
)

/**
 * The e-signature provider's callback (no firm token). The signature is verified before anything is read (401
 * `invalid_signature`); the proposal's firm is found from its signing requests, and the firm's `firm.practice` flag
 * decides like everywhere else (404 when off). In the firm's transaction: a repeated event id changes nothing; the
 * proposal moves (`viewed`, `signed`, `declined`, else 409 `transition_not_allowed`), a history line names the
 * signer (the recipient contact). A signature locks the proposal (`proposal_signed`), makes its engagements, makes a
 * prospect a client and announces `practice.proposal.signed.v1`, which work-service turns into jobs.
 */
class ProposalSigningService(
    core: RecordCore,
    inbox: SignatureInbox,
    private val flags: FeatureFlags,
    private val effects: SigningEffects,
) {
    private val provider = inbox.provider
    private val callbacks = inbox.reader
    private val signatures = inbox.signatures
    private val store = core.store
    private val transactions = core.transactions
    private val views = core.views
    private val clock = core.clock

    fun callback(command: SignCallbackCommand) {
        if (!provider.verifyCallback(command.body, command.signature)) throw InvalidSignatureException()
        val outcome = callbacks.read(command.body)
        val firmId = transactions.withoutFirm { signatures.firmOfRequest(command.proposalId) } ?: throw NotFoundException()
        if (!flags.enabled(FeatureFlags.PRACTICE, firmId.toString(), emptySet())) throw NotFoundException()
        transactions.inFirm(firmId) { apply(firmId, command.proposalId, outcome) }
    }

    /** The outcome applied in the firm's transaction (the caller bound it): the callback's way in, and the portal's acceptance (AF32). */
    fun apply(
        firmId: UUID,
        proposalId: UUID,
        outcome: SignOutcome,
    ) {
        val kind = ProposalKind
        val current = store.reader.findForUpdate(kind.table, firmId, proposalId)?.let(store.rows::toModel) ?: throw NotFoundException()
        if (signatures.seen(firmId, outcome.eventId)) return
        views.requireMovable(kind, current)
        val move = kind.commands.move(current.status, targetOf(outcome.outcome), Unit)
        val now = clock.instant()
        val data = current.data.deepCopy()
        val signedAt = outcome.occurredAt ?: now
        if (move.to == ProposalKind.SIGNED) data.put(ProposalRules.SIGNED_AT, signedAt.toString())
        if (move.to == ProposalKind.VIEWED) data.put(ProposalRules.VIEWED_AT, now.toString())
        if (move.to == ProposalKind.DECLINED && outcome.note != null) data.put(ProposalRules.DECLINE_REASON, outcome.note)
        val updated = current.copy(version = current.version + 1, status = move.to, data = data, updatedAt = now)
        store.writer.update(kind.table, store.rows.toRow(updated))
        val signer = current.data.path(ProposalRules.RECIPIENT_ID).asText(Actor.SYSTEM_ID)
        store.activity.add(
            RecordRef(firmId, kind.type, proposalId),
            HistoryLine(now, signer, HistoryKind.TRANSITION, from = current.status, to = move.to),
        )
        signatures.addEvent(SignatureEventRow(firmId, outcome.eventId, proposalId, outcome.outcome, outcome.documentRef, now))
        if (move.to == ProposalKind.SIGNED) signed(updated, LocalDate.ofInstant(signedAt, clock.zone))
    }

    private fun signed(
        proposal: StoredRecord,
        signedOn: LocalDate,
    ) {
        val engagements = effects.engagements.fromProposal(proposal, signedOn)
        effects.activation.activate(proposal.firmId, proposal.clientId, Actor.SYSTEM)
        effects.events.proposalSigned(proposal.firmId, null, proposal.id, proposal.clientId, engagements)
    }

    private fun targetOf(outcome: String): String =
        when (outcome) {
            SignOutcome.VIEWED -> ProposalKind.VIEWED
            SignOutcome.SIGNED -> ProposalKind.SIGNED
            else -> ProposalKind.DECLINED
        }
}
