package bg.taxfiller.practice.service

import bg.taxfiller.practice.model.Caller
import bg.taxfiller.practice.model.ContentChangedException
import bg.taxfiller.practice.model.FeatureFlags
import bg.taxfiller.practice.model.FieldProblem
import bg.taxfiller.practice.model.PoaApproval
import bg.taxfiller.practice.model.PoaApproveCommand
import bg.taxfiller.practice.model.PoaCopy
import bg.taxfiller.practice.model.PoaKind
import bg.taxfiller.practice.model.PoaText
import bg.taxfiller.practice.model.PoaTextView
import bg.taxfiller.practice.model.PortalPoa
import bg.taxfiller.practice.model.RecordTables
import bg.taxfiller.practice.model.StoredRecord
import bg.taxfiller.practice.model.ValidationFailedException
import bg.taxfiller.practice.repository.PoaApprovals
import bg.taxfiller.records.HistoryKind
import bg.taxfiller.records.HistoryLine
import bg.taxfiller.records.RecordRef
import bg.taxfiller.records.TransitionNotAllowedException
import bg.taxfiller.security.authz.Decision
import bg.taxfiller.security.authz.DenyReason
import bg.taxfiller.security.authz.Permission
import bg.taxfiller.security.authz.Subjects
import bg.taxfiller.web.ForbiddenException
import bg.taxfiller.web.NotFoundException
import bg.taxfiller.web.authz.PermissionGuard
import java.time.Instant
import java.util.UUID

/** What the portal's powers of attorney need besides the record core: the texts, the approvals, who is told, access. */
data class PortalPoaParts(
    val texts: PoaTexts,
    val approvals: PoaApprovals,
    val notices: PoaNotices,
    val entities: PortalEntityService,
    val flags: FeatureFlags,
    val guard: PermissionGuard,
)

/**
 * The client's side of a power of attorney (AF59, V45; flag `portal.journey`; off: 404). A portal contact reads the full
 * text with its hash, approves exactly that text (the tick, a typed name of 2 to 120 characters and the hash; 409
 * `content_changed` when the text differs now), gets a copy to keep and may withdraw at any time.
 *
 * An approval is not a signature before the authority (its form requirement is `[verify]`): the power stays `signing`
 * with `approvedAt` until the firm records the real signature. The approved text is kept whole and never changes.
 * Withdrawing (ЗЗД чл. 38: always possible, not waivable) revokes the power at once, also for a client group that is
 * former. Both are idempotent, leave a history line by the contact and tell the firm. A contact whose accesses name some
 * entities sees and decides on the powers of those only.
 */
class PortalPoaService(
    private val core: RecordCore,
    private val parts: PortalPoaParts,
) {
    private val store = core.store
    private val texts = parts.texts

    fun list(
        caller: Caller,
        clientId: UUID,
    ): List<PortalPoa> =
        core.transactions.inFirm(caller.firmId) {
            requireOn(caller)
            requireReadable(caller, clientId)
            val entities = entitiesOf(caller, clientId)
            store.reader
                .byClients(PoaKind.table, caller.firmId, listOf(clientId))
                .map(store.rows::toModel)
                .filter { visible(it, entities) }
                .sortedByDescending { it.createdAt }
                .map(::portalView)
        }

    fun approve(
        caller: Caller,
        id: UUID,
        command: PoaApproveCommand,
    ): PortalPoa =
        core.transactions.inFirm(caller.firmId) {
            val current = locked(caller, id)
            if (PoaTexts.instantIn(current, PoaKind.APPROVED_AT) != null) return@inFirm portalView(current)
            core.views.requireMovable(PoaKind, current)
            if (current.status != PoaKind.SIGNING) throw TransitionNotAllowedException(current.status, APPROVED)
            val now = core.clock.instant()
            val approval = approvalOf(caller, current, command, now)
            parts.approvals.add(approval)
            val data = current.data.deepCopy().put(PoaKind.APPROVED_AT, now.toString())
            val updated = current.copy(version = current.version + 1, data = data, updatedAt = now)
            store.writer.update(PoaKind.table, store.rows.toRow(updated))
            addLine(caller, id, HistoryLine(now, caller.actorId, HistoryKind.EDITED, changes = listOf(PoaKind.APPROVED_AT)))
            parts.notices.approved(updated, caller.sub)
            portalView(updated)
        }

    fun withdraw(
        caller: Caller,
        id: UUID,
    ): PortalPoa =
        core.transactions.inFirm(caller.firmId) {
            val current = locked(caller, id)
            if (current.status == PoaKind.REVOKED) return@inFirm portalView(current)
            if (!withdrawable(current)) throw TransitionNotAllowedException(current.status, PoaKind.REVOKED)
            val move = PoaKind.clientMoves.move(current.status, PoaKind.REVOKED, Unit)
            val now = core.clock.instant()
            val data = current.data.deepCopy().put(PoaKind.WITHDRAWN_AT, now.toString())
            val updated = current.copy(version = current.version + 1, status = move.to, data = data, updatedAt = now)
            store.writer.update(PoaKind.table, store.rows.toRow(updated))
            addLine(caller, id, HistoryLine(now, caller.actorId, HistoryKind.TRANSITION, from = current.status, to = move.to))
            parts.notices.withdrawn(updated)
            portalView(updated)
        }

    /** The approved text with who approved it and when; 404 when no full text was approved. */
    fun copy(
        caller: Caller,
        id: UUID,
    ): PoaCopy =
        core.transactions.inFirm(caller.firmId) {
            requireOn(caller)
            val poa = store.reader.find(PoaKind.table, caller.firmId, id)?.let(store.rows::toModel) ?: throw NotFoundException()
            if (!visible(poa, entitiesOf(caller, poa.clientId))) throw NotFoundException()
            val approved = texts.approvalOf(poa) ?: throw NotFoundException()
            val text = approved.text ?: throw NotFoundException()
            val withdrawn = PoaTexts.instantIn(poa, PoaKind.WITHDRAWN_AT)
            val document = PoaCopies.document(text, approved.view, withdrawn)
            PoaCopy(id, PoaCopies.fileName(approved.view.approvedAt), document, text.hash, approved.view.approvedAt, withdrawn)
        }

    /** The text as a member of the firm reads it, before and after the approval; `client.read` was decided before the handler. */
    fun textFor(
        caller: Caller,
        id: UUID,
    ): PoaTextView =
        core.transactions.inFirm(caller.firmId) {
            requireOn(caller)
            val poa = store.reader.find(PoaKind.table, caller.firmId, id)?.let(store.rows::toModel) ?: throw NotFoundException()
            val draft = texts.draft(poa)
            val approved = texts.approvalOf(poa)
            PoaTextView(id, shown(approved, draft.text), draft.missingInPoa + draft.missingInFirm.map { "firm.$it" }, approved?.view)
        }

    private fun approvalOf(
        caller: Caller,
        poa: StoredRecord,
        command: PoaApproveCommand,
        now: Instant,
    ): PoaApproval {
        val name = command.signerName?.trim().orEmpty()
        val hash = command.contentHash.orEmpty()
        val problems = mutableListOf<FieldProblem>()
        if (command.consent != true) problems += FieldProblem(CONSENT, "required")
        if (name.length !in NAME_LENGTH || name.any { it.isISOControl() }) problems += FieldProblem(SIGNER_NAME, "invalid")
        if (hash.isEmpty()) problems += FieldProblem(CONTENT_HASH, "required")
        if (command.ipHash != null && !HEX64.matches(command.ipHash)) problems += FieldProblem(IP_HASH, "invalid")
        if (problems.isNotEmpty()) throw ValidationFailedException(problems)
        val text = texts.draft(poa).text ?: throw ContentChangedException()
        if (hash != text.hash) throw ContentChangedException()
        val facts = PoaContent.hash(poa.data)
        return PoaApproval(UUID.randomUUID(), caller.firmId, poa.id, caller.sub, name, text, hash, facts, command.ipHash, now)
    }

    private fun portalView(poa: StoredRecord): PortalPoa {
        val draft = texts.draft(poa).text
        val approved = texts.approvalOf(poa)
        val waits = poa.status == PoaKind.SIGNING && PoaTexts.instantIn(poa, PoaKind.APPROVED_AT) == null
        return PortalPoa(
            id = poa.id,
            clientId = poa.clientId,
            entityId = uuidIn(poa.data, PoaTexts.ENTITY_ID),
            scope = poa.data.path(PoaTexts.SCOPE).asText(),
            holderKind = poa.data.path(PoaTexts.HOLDER_KIND).asText(FIRM),
            status = poa.status,
            documentId = uuidIn(poa.data, DOCUMENT_ID),
            text = shown(approved, draft),
            approval = approved?.view,
            withdrawnAt = PoaTexts.instantIn(poa, PoaKind.WITHDRAWN_AT),
            canApprove = waits && draft != null,
            canWithdraw = withdrawable(poa),
        )
    }

    /** The approved text while the power still says it, else the text as it would read now. */
    private fun shown(
        approved: PoaApproved?,
        draft: PoaText?,
    ): PoaText? = approved?.takeIf { it.view.current }?.text ?: draft

    /** Something was given: the text approved online, or a signature the firm recorded. */
    private fun withdrawable(poa: StoredRecord): Boolean =
        when (poa.status) {
            PoaKind.SIGNING -> PoaTexts.instantIn(poa, PoaKind.APPROVED_AT) != null
            else -> PoaKind.clientMoves.targetOf(poa.status, PoaKind.WITHDRAW) != null
        }

    /** Sent to the client; a revoked one only while the client gave or withdrew something in it. Of [entities] only. */
    private fun visible(
        poa: StoredRecord,
        entities: Set<UUID>,
    ): Boolean {
        if (uuidIn(poa.data, PoaTexts.ENTITY_ID) !in entities) return false
        if (poa.status != PoaKind.REVOKED) return poa.status in VISIBLE
        return PoaTexts.instantIn(poa, PoaKind.WITHDRAWN_AT) != null || texts.approvalOf(poa) != null
    }

    private fun entitiesOf(
        caller: Caller,
        clientId: UUID,
    ): Set<UUID> =
        parts.entities
            .listFor(caller, clientId)
            .map { it.id }
            .toSet()

    private fun locked(
        caller: Caller,
        id: UUID,
    ): StoredRecord {
        requireOn(caller)
        val poa = store.reader.findForUpdate(PoaKind.table, caller.firmId, id)?.let(store.rows::toModel) ?: throw NotFoundException()
        if (!visible(poa, entitiesOf(caller, poa.clientId))) throw NotFoundException()
        return poa
    }

    private fun addLine(
        caller: Caller,
        id: UUID,
        line: HistoryLine,
    ) = store.activity.add(RecordRef(caller.firmId, PoaKind.type, id), line)

    /** The list names its client group in the query, so `portal.read` on it is decided here: hidden or unknown is 404. */
    private fun requireReadable(
        caller: Caller,
        clientId: UUID,
    ) {
        store.reader.find(RecordTables.CLIENT_GROUP, caller.firmId, clientId) ?: throw NotFoundException()
        val resource = ClientReferences.resourceOf(caller.firmId, clientId)
        val decision = parts.guard.decide(Subjects.of(caller.principal), listOf(Permission.PORTAL_READ), resource)
        if (decision !is Decision.Deny) return
        if (decision.reason == DenyReason.NOT_FOUND) throw NotFoundException()
        throw ForbiddenException(decision.reason.code)
    }

    private fun requireOn(caller: Caller) {
        if (!parts.flags.enabled(FeatureFlags.JOURNEY, caller.firmId.toString(), emptySet())) throw NotFoundException()
    }

    private companion object {
        val VISIBLE = setOf(PoaKind.SIGNING, PoaKind.SIGNED, PoaKind.ACTIVE, PoaKind.RENEWING)
        val HEX64 = Regex("^[0-9a-f]{64}$")
        val NAME_LENGTH = 2..120
        const val APPROVED = "approved"
        const val CONSENT = "consent"
        const val SIGNER_NAME = "signerName"
        const val CONTENT_HASH = "contentHash"
        const val IP_HASH = "ipHash"
        const val DOCUMENT_ID = "documentId"
        const val FIRM = "firm"
    }
}
