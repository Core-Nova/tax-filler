package bg.taxfiller.identity.model

import java.time.Instant
import java.util.UUID

/** The `ws_roles` value of a portal contact; never a firm role and never together with one. */
const val CONTACT_ROLE = "contact"

/** What goes into an access token as `ws` and `ws_roles`: the firm roles of a member, or only [CONTACT_ROLE]. */
data class Workspace(
    val firmId: UUID,
    val roles: Set<String>,
)

/**
 * An invitation to a firm's client portal (`contact_invitation`), for one portal access of practice-service. The
 * address is known only as a hash.
 */
data class ContactInvitation(
    val id: UUID,
    val firmId: UUID,
    val portalAccessId: UUID,
    val emailHash: String,
    val status: InvitationStatus,
    val expiresAt: Instant,
    val createdBy: UUID,
    val createdAt: Instant,
) {
    fun isOpen(now: Instant): Boolean = status == InvitationStatus.OPEN && now.isBefore(expiresAt)
}

/** A portal access as practice-service last announced it: [active] only when [accountId] may use it now. */
data class PortalContactState(
    val firmId: UUID,
    val portalAccessId: UUID,
    val accountId: UUID?,
    val active: Boolean,
    val changedAt: Instant,
    /** The client group of the access (V48), so that its deletion finds the row; null when it was stored before that. */
    val clientId: UUID? = null,
)
