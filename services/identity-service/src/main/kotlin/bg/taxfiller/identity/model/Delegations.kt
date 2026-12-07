package bg.taxfiller.identity.model

import java.security.MessageDigest
import java.time.Instant
import java.time.LocalDate
import java.util.UUID

/** Where a grant stands: [ACTIVE] until its end, [REVOKED] by the client or the accountant, [EXPIRED] by the clock. */
enum class GrantStatus(
    val code: String,
) {
    ACTIVE("active"),
    REVOKED("revoked"),
    EXPIRED("expired"),
    ;

    companion object {
        fun of(code: String): GrantStatus = entries.first { it.code == code }
    }
}

/** Where an invitation stands; an open one past its `expiresAt` is treated as expired without a write. */
enum class InvitationStatus(
    val code: String,
) {
    OPEN("open"),
    ACCEPTED("accepted"),
    CANCELLED("cancelled"),
    ;

    companion object {
        fun of(code: String): InvitationStatus = entries.first { it.code == code }
    }
}

/** What a grant (and the invitation that leads to it) allows: scopes, tax years, countries and the end. */
data class GrantTerms(
    val scopes: Set<String>,
    val taxYears: Set<Int>,
    val countries: Set<String>,
    val expiresAt: Instant,
)

/**
 * A client's permission for an accountant to act for them (`delegation_grant`). A grant to a firm ([granteeKind]
 * `FIRM`, AX04) may be used by the working members of [firmId]; [accountantUserId] is then the member who accepted it.
 */
data class DelegationGrant(
    val id: UUID,
    val clientUserId: UUID,
    val accountantUserId: UUID,
    val terms: GrantTerms,
    val status: GrantStatus,
    val createdAt: Instant,
    val revokedAt: Instant?,
    val revokedBy: UUID?,
    val granteeKind: GranteeKind = GranteeKind.ACCOUNTANT,
    val firmId: UUID? = null,
) {
    /** Active and not past its end at [now]; the expiry job may not have marked it yet. */
    fun isLive(now: Instant): Boolean = status == GrantStatus.ACTIVE && now.isBefore(terms.expiresAt)
}

/** An invitation sent by a client (`delegation_invitation`); the invited address is known only as a hash. */
data class DelegationInvitation(
    val id: UUID,
    val clientUserId: UUID,
    val accountantEmailHash: String,
    val terms: GrantTerms,
    val expiresAt: Instant,
    val status: InvitationStatus,
    val createdAt: Instant,
    val grantId: UUID?,
) {
    fun isOpen(now: Instant): Boolean = status == InvitationStatus.OPEN && now.isBefore(expiresAt)
}

/** What a client asks for when inviting an accountant; [lastDay] is the last day the grant works (inclusive). */
data class InvitationRequest(
    val email: String,
    val scopes: Set<String>,
    val taxYears: Set<Int>,
    val countries: Set<String>,
    val lastDay: LocalDate,
)

/** A new invitation as it is stored; [codeHash] is the SHA-256 of the code that goes into the mail. */
data class NewInvitation(
    val id: UUID,
    val clientUserId: UUID,
    val accountantEmailHash: String,
    val codeHash: String,
    val terms: GrantTerms,
    val createdAt: Instant,
    val expiresAt: Instant,
)

/** Both sides of a person's delegations: grants given, grants held and invitations still open. */
data class MyDelegations(
    val given: List<DelegationGrant>,
    val held: List<DelegationGrant>,
    val openInvitations: List<DelegationInvitation>,
)

/** The address of an invitation as stored: SHA-256 of the trimmed, lower-cased address, never the address itself. */
object EmailHashes {
    fun of(email: String): String =
        MessageDigest
            .getInstance("SHA-256")
            .digest(email.trim().lowercase().toByteArray())
            .joinToString("") { "%02x".format(it) }
}
