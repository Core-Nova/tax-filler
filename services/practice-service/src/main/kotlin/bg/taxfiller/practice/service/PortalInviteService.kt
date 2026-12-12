package bg.taxfiller.practice.service

import bg.taxfiller.practice.model.BearerTokenSource
import bg.taxfiller.practice.model.Caller
import bg.taxfiller.practice.model.ContactKind
import bg.taxfiller.practice.model.PortalAccessKind
import bg.taxfiller.practice.model.PortalInvitations
import bg.taxfiller.practice.model.RecordTables
import bg.taxfiller.practice.model.RecordView
import bg.taxfiller.practice.model.StoredRecord
import bg.taxfiller.practice.model.ValidationFailedException
import bg.taxfiller.records.HistoryKind
import bg.taxfiller.records.HistoryLine
import bg.taxfiller.records.IfMatch
import bg.taxfiller.records.RecordRef
import bg.taxfiller.records.TransitionNotAllowedException
import bg.taxfiller.web.NotFoundException
import org.slf4j.LoggerFactory
import java.util.UUID

/**
 * Sends (or sends again) the invitation of a portal access that waits for its contact: the version read, the client not
 * former, status `invited` (else 409 `transition_not_allowed`), an active contact with an address (else 400), then
 * identity-service's invitation, whose id the access keeps: only its acceptance activates it. The row stays locked
 * meanwhile, so an acceptance cannot overtake the id. `client.write` was decided before the handler.
 */
class PortalInviteService(
    core: RecordCore,
    private val invitations: PortalInvitations,
    private val tokens: BearerTokenSource,
) {
    private val store = core.store
    private val transactions = core.transactions
    private val views = core.views
    private val clock = core.clock

    fun invite(
        caller: Caller,
        id: UUID,
        ifMatch: String?,
    ): RecordView =
        transactions.inFirm(caller.firmId) {
            val kind = PortalAccessKind
            val current = store.reader.findForUpdate(kind.table, caller.firmId, id)?.let(store.rows::toModel) ?: throw NotFoundException()
            IfMatch.require(ifMatch, current.version)
            views.requireMovable(kind, current)
            if (current.status != PortalAccessKind.INVITED) throw TransitionNotAllowedException(current.status, PortalAccessKind.INVITED)
            val invitation = invitations.invite(id, addressOf(current), tokens.current())
            val now = clock.instant()
            val data =
                current.data
                    .deepCopy()
                    .put(PortalAccessKind.INVITATION_ID, invitation.toString())
                    .put(PortalAccessKind.INVITED_AT, now.toString())
            val updated = current.copy(version = current.version + 1, data = data, updatedAt = now)
            store.writer.update(kind.table, store.rows.toRow(updated))
            val changes = listOf(PortalAccessKind.INVITATION_ID, PortalAccessKind.INVITED_AT)
            store.activity.add(
                RecordRef(caller.firmId, kind.type, id),
                HistoryLine(now, caller.actorId, HistoryKind.EDITED, changes = changes),
            )
            views.view(kind, caller, updated)
        }

    /** The address of the access's contact; 400 when the contact is gone, inactive or has none. */
    private fun addressOf(access: StoredRecord): String {
        val contact = uuidIn(access.data, PortalAccessKind.CONTACT_ID)?.let { store.reader.find(RecordTables.CONTACT, access.firmId, it) }
        if (contact == null) throw ValidationFailedException(PortalAccessKind.CONTACT_ID, "not_found")
        if (contact.status != ContactKind.initialStatus) throw ValidationFailedException(PortalAccessKind.CONTACT_ID, "inactive")
        val email =
            store.rows
                .toModel(contact)
                .data
                .path(EMAIL)
                .asText("")
        return email.ifBlank { throw ValidationFailedException(EMAIL, "required") }
    }

    private companion object {
        const val EMAIL = "email"
    }
}

/**
 * Activates a portal access when its contact accepted (`identity.firm.contact_joined.v1`): only the access of the
 * event's own firm, still waiting, and for the invitation it asked for last. Anything else (withdrawn, invited again, a
 * former client, a second delivery) is left alone.
 */
class PortalJoinService(
    private val core: RecordCore,
    private val writer: PortalAccessWriter,
) {
    private val log = LoggerFactory.getLogger(PortalJoinService::class.java)

    fun joined(
        firmId: UUID,
        portalAccessId: UUID,
        invitationId: UUID,
        userId: UUID,
    ) = core.transactions.inFirm(firmId) {
        val store = core.store
        val access = store.reader.findForUpdate(PortalAccessKind.table, firmId, portalAccessId)?.let(store.rows::toModel)
        if (access != null && awaits(access, invitationId)) {
            writer.join(access, userId)
            log.info("portal contact joined firm={} access={}", firmId, portalAccessId)
        } else {
            log.info("portal acceptance ignored firm={} access={}", firmId, portalAccessId)
        }
    }

    private fun awaits(
        access: StoredRecord,
        invitationId: UUID,
    ): Boolean =
        access.status == PortalAccessKind.INVITED &&
            uuidIn(access.data, PortalAccessKind.INVITATION_ID) == invitationId &&
            core.views.lockOf(PortalAccessKind, access) == null
}
