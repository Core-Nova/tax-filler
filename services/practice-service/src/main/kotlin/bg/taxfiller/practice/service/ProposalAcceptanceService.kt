package bg.taxfiller.practice.service

import bg.taxfiller.practice.model.AcceptCommand
import bg.taxfiller.practice.model.Caller
import bg.taxfiller.practice.model.FeatureFlags
import bg.taxfiller.practice.model.FieldProblem
import bg.taxfiller.practice.model.PortalProposal
import bg.taxfiller.practice.model.ProposalContentChangedException
import bg.taxfiller.practice.model.ProposalExpiredException
import bg.taxfiller.practice.model.ProposalKind
import bg.taxfiller.practice.model.SignOutcome
import bg.taxfiller.practice.model.StoredRecord
import bg.taxfiller.practice.model.ValidationFailedException
import bg.taxfiller.practice.repository.AcceptanceRow
import bg.taxfiller.practice.repository.ProposalFlow
import bg.taxfiller.records.AbsenceCover
import bg.taxfiller.records.TransitionNotAllowedException
import bg.taxfiller.web.NotFoundException
import java.time.Instant
import java.util.UUID

/** What the acceptance needs besides the record core: the signing service it ends in, the acceptance register, the flags and a consumer's contract (V44). */
data class AcceptanceParts(
    val signing: ProposalSigningService,
    val flow: ProposalFlow,
    val flags: FeatureFlags,
    val information: ConsumerInformationService,
    val consumers: ConsumerContractService,
)

/**
 * A client's online acceptance (AF32, flag `firm.proposals`, off: 404). The portal contact's right (`portal.read`,
 * `portal.sign` on the proposal's client group) was decided before the handler. A draft or withdrawn proposal is 404 to
 * the client. Viewing moves `sent` to `viewed` once. Accepting needs the tick, a typed name (2 to 120 characters) and
 * the text version's hash (409 `content_changed` when the proposal's differs), and a proposal still valid today (409
 * `proposal_expired`); it writes the acceptance (name, tick, time, hash of the address, hash of the text) and ends in
 * the provider callback's own path ([ProposalSigningService.apply]): signed, one engagement per line, the prospect a
 * client, `practice.proposal.signed.v1`. A second accept of a signed proposal changes nothing and answers the same.
 * V44: a private person also quotes the hash of the consumer information shown and may ask for an early start.
 * Declining takes a reason. A qualified e-signature is AF33 phase 2; this is the simple one.
 */
class ProposalAcceptanceService(
    core: RecordCore,
    private val parts: AcceptanceParts,
) {
    private val store = core.store
    private val transactions = core.transactions
    private val clock = core.clock
    private val flow = parts.flow

    fun listFor(
        caller: Caller,
        clientId: UUID,
    ): List<PortalProposal> =
        transactions.inFirm(caller.firmId) {
            requireOn(caller)
            store.reader
                .byClients(ProposalKind.table, caller.firmId, listOf(clientId))
                .map(store.rows::toModel)
                .filter { it.status in VISIBLE }
                .sortedByDescending { it.createdAt }
                .map(::portalView)
        }

    fun view(
        caller: Caller,
        id: UUID,
    ): PortalProposal =
        transactions.inFirm(caller.firmId) {
            requireOn(caller)
            val current = visible(caller, id)
            if (current.status == ProposalKind.SENT) {
                parts.signing.apply(caller.firmId, id, SignOutcome("view-$id", SignOutcome.VIEWED, null, null))
            }
            portalView(visible(caller, id))
        }

    /** 404 unless the client may see the proposal (sent or later); marks nothing viewed. */
    fun requireVisible(
        caller: Caller,
        id: UUID,
    ) {
        transactions.inFirm(caller.firmId) {
            requireOn(caller)
            visible(caller, id)
        }
    }

    fun accept(
        caller: Caller,
        id: UUID,
        command: AcceptCommand,
    ): PortalProposal =
        transactions.inFirm(caller.firmId) {
            requireOn(caller)
            val current = lock(caller, id)
            if (current.status == ProposalKind.SIGNED) return@inFirm portalView(current)
            requireOpen(current)
            val now = clock.instant()
            val row = acceptance(caller, current, command, now)
            val shown = parts.information.shown(current, command.consumer)
            flow.addAcceptance(row)
            shown?.let { parts.consumers.conclude(current, it, now) }
            parts.signing.apply(caller.firmId, id, SignOutcome("accept-$id", SignOutcome.SIGNED, now, null))
            portalView(visible(caller, id))
        }

    fun decline(
        caller: Caller,
        id: UUID,
        reason: String?,
    ): PortalProposal =
        transactions.inFirm(caller.firmId) {
            requireOn(caller)
            val current = lock(caller, id)
            if (current.status == ProposalKind.DECLINED) return@inFirm portalView(current)
            requireOpen(current)
            val text = reason?.trim().orEmpty()
            if (text.isEmpty() ||
                text.length > MAX_REASON
            ) {
                throw ValidationFailedException(REASON, if (text.isEmpty()) "required" else "too_long")
            }
            parts.signing.apply(caller.firmId, id, SignOutcome("decline-$id", SignOutcome.DECLINED, clock.instant(), null, text))
            portalView(visible(caller, id))
        }

    private fun acceptance(
        caller: Caller,
        proposal: StoredRecord,
        command: AcceptCommand,
        now: Instant,
    ): AcceptanceRow {
        val name = command.signerName?.trim().orEmpty()
        val problems = mutableListOf<FieldProblem>()
        if (command.consent != true) problems += FieldProblem(CONSENT, "required")
        if (name.length !in NAME_LENGTH) problems += FieldProblem(SIGNER_NAME, "invalid")
        val hash = command.contentHash.orEmpty()
        if (hash.isEmpty()) problems += FieldProblem(CONTENT_HASH, "required")
        if (command.ipHash != null && !HEX64.matches(command.ipHash)) problems += FieldProblem(IP_HASH, "invalid")
        if (problems.isNotEmpty()) throw ValidationFailedException(problems)
        if (hash != proposal.data.path(ProposalRules.CONTENT_HASH).asText()) throw ProposalContentChangedException()
        return AcceptanceRow(caller.firmId, proposal.id, caller.sub, name, hash, command.ipHash, now)
    }

    /** Out for signature and valid today; a lapsed validity is 409 `proposal_expired` (the sweep moves it to `expired`). */
    private fun requireOpen(proposal: StoredRecord) {
        if (proposal.status != ProposalKind.SENT && proposal.status != ProposalKind.VIEWED) {
            throw TransitionNotAllowedException(proposal.status, ProposalKind.SIGNED)
        }
        if (lapsed(proposal)) throw ProposalExpiredException()
    }

    private fun lapsed(proposal: StoredRecord): Boolean {
        val validUntil = dateIn(proposal.data, ProposalRules.VALID_UNTIL) ?: return false
        return validUntil.isBefore(AbsenceCover.dayOf(clock.instant()))
    }

    private fun lock(
        caller: Caller,
        id: UUID,
    ): StoredRecord =
        store.reader
            .findForUpdate(ProposalKind.table, caller.firmId, id)
            ?.let(store.rows::toModel)
            ?.takeIf { it.status in VISIBLE } ?: throw NotFoundException()

    private fun visible(
        caller: Caller,
        id: UUID,
    ): StoredRecord =
        store.reader
            .find(ProposalKind.table, caller.firmId, id)
            ?.let(store.rows::toModel)
            ?.takeIf { it.status in VISIBLE } ?: throw NotFoundException()

    private fun portalView(proposal: StoredRecord): PortalProposal {
        val accepted = if (proposal.status == ProposalKind.SIGNED) flow.acceptanceOf(proposal.id) else null
        val open = (proposal.status == ProposalKind.SENT || proposal.status == ProposalKind.VIEWED) && !lapsed(proposal)
        return PortalProposal(
            proposal.id,
            proposal.clientId,
            proposal.status,
            proposal.data,
            accepted?.acceptedAt,
            accepted?.signerName,
            open,
            parts.consumers.viewOf(proposal),
        )
    }

    private fun requireOn(caller: Caller) {
        if (!parts.flags.enabled(FeatureFlags.PROPOSALS, caller.firmId.toString(), emptySet())) throw NotFoundException()
    }

    private companion object {
        val VISIBLE = setOf(ProposalKind.SENT, ProposalKind.VIEWED, ProposalKind.SIGNED, ProposalKind.DECLINED, ProposalKind.EXPIRED)
        val HEX64 = Regex("^[0-9a-f]{64}$")
        val NAME_LENGTH = 2..120
        const val MAX_REASON = 500
        const val REASON = "reason"
        const val CONSENT = "consent"
        const val SIGNER_NAME = "signerName"
        const val CONTENT_HASH = "contentHash"
        const val IP_HASH = "ipHash"
    }
}
