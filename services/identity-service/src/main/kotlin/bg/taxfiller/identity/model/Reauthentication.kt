package bg.taxfiller.identity.model

import java.time.Instant
import java.util.UUID

/** What a re-authentication proves the person for; only account deletion today. */
object ReauthPurpose {
    const val DELETE_ACCOUNT = "delete_account"
}

/** One started re-authentication: the ticket's SHA-256 and the session (`sid` of the owner's token) it was asked from. */
data class ReauthAttempt(
    val id: UUID,
    val userId: UUID,
    val purpose: String,
    val sessionId: String,
    val ticketHash: String,
    val ticketExpiresAt: Instant,
    val createdAt: Instant,
) {
    /** Never prints the hash or the session id. */
    override fun toString(): String = "ReauthAttempt(id=$id)"
}

/**
 * The owner [userId] redeemed the ticket of attempt [attemptId] in this browser and is on the way to Google to sign in
 * again (kept in the server-side session, single use). The browser's own sign-in, if any, is kept aside and put back after.
 */
data class Reauthenticate(
    val userId: UUID,
    val attemptId: UUID,
    override val expiresAt: Instant,
) : PendingExternal

/** Why a re-authentication cannot start. */
enum class ReauthStartRefusal { UNAVAILABLE, NOT_FOUND, PASSWORD_SET, NOT_LINKED, NO_SESSION }

/** A re-authentication start: the address to open, or why not. */
data class ReauthStartResult(
    val start: LinkStart? = null,
    val refusal: ReauthStartRefusal? = null,
)

/** What the Google round trip of a re-authentication proved; [param] is the `?google=` value of the way back. */
enum class ReauthOutcome(
    val param: String,
) {
    CONFIRMED("reauthenticated"),

    /** Google signed in a different Google account than the one linked to this account. */
    OTHER_ACCOUNT("google_other_account"),

    /** Google says the address is not verified: refused as a sign-in would be. */
    EMAIL_UNVERIFIED(ExternalRefusal.EMAIL_UNVERIFIED.param),

    /** The attempt ran out, was replaced, or the account changed meanwhile. */
    FAILED("google_failed"),
}
