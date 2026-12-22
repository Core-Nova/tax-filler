package bg.taxfiller.practice.service

import bg.taxfiller.practice.model.Caller
import bg.taxfiller.practice.model.ConsentDecision
import bg.taxfiller.practice.model.FeatureFlags
import bg.taxfiller.practice.model.RecordTables
import bg.taxfiller.practice.repository.ContactConsents
import bg.taxfiller.practice.repository.PortalContacts
import bg.taxfiller.security.authz.Decision
import bg.taxfiller.security.authz.DenyReason
import bg.taxfiller.security.authz.Permission
import bg.taxfiller.security.authz.Subjects
import bg.taxfiller.web.ForbiddenException
import bg.taxfiller.web.NotFoundException
import bg.taxfiller.web.authz.PermissionGuard
import java.util.UUID

/** What the portal's news consent reads besides the consents: the contact behind the account and the access check. */
data class NewsConsentParts(
    val consents: ContactConsents,
    val contacts: PortalContacts,
    val guard: PermissionGuard,
    val flags: FeatureFlags,
    /** The version of the firm-news text she agrees to when she gives her consent again. */
    val textVersion: String,
)

/**
 * A portal contact's consent to the firm's news (AF56, flag `portal.self_signup`; off: 404): she reads her last
 * decision for one client group and withdraws it, or gives it again (the current text version). The decision is hers:
 * it belongs to the contact of her active access in that group (none: 404), and `portal.read` on the group is decided
 * here. Every decision is a new `contact_consent` row; nothing goes into an event or a log.
 */
class NewsConsentService(
    private val core: RecordCore,
    private val parts: NewsConsentParts,
) {
    fun read(
        caller: Caller,
        clientId: UUID,
    ): ConsentDecision? =
        core.transactions.inFirm(caller.firmId) {
            val contact = ownContact(caller, clientId)
            parts.consents.current(caller.firmId, listOf(contact))[contact]
        }

    fun decide(
        caller: Caller,
        clientId: UUID,
        decision: String,
    ): ConsentDecision? =
        core.transactions.inFirm(caller.firmId) {
            val contact = ownContact(caller, clientId)
            val current = parts.consents.current(caller.firmId, listOf(contact))[contact]
            if (current?.decision != decision && (current != null || decision == GIVEN)) {
                val version = if (decision == GIVEN) parts.textVersion else current?.textVersion ?: parts.textVersion
                parts.consents.decide(caller.firmId, contact, decision, version, core.clock.instant())
            }
            parts.consents.current(caller.firmId, listOf(contact))[contact]
        }

    /** The contact of the caller's active access in [clientId], after the flag and `portal.read` on the group. */
    private fun ownContact(
        caller: Caller,
        clientId: UUID,
    ): UUID {
        if (!parts.flags.enabled(FeatureFlags.SELF_SIGNUP, caller.firmId.toString(), emptySet())) throw NotFoundException()
        core.store.reader.find(RecordTables.CLIENT_GROUP, caller.firmId, clientId) ?: throw NotFoundException()
        val resource = ClientReferences.resourceOf(caller.firmId, clientId)
        val decided = parts.guard.decide(Subjects.of(caller.principal), listOf(Permission.PORTAL_READ), resource)
        if (decided is Decision.Deny) {
            if (decided.reason == DenyReason.NOT_FOUND) throw NotFoundException()
            throw ForbiddenException(decided.reason.code)
        }
        return parts.contacts.contactOf(caller.firmId, clientId, caller.sub) ?: throw NotFoundException()
    }

    private companion object {
        const val GIVEN = "given"
    }
}
