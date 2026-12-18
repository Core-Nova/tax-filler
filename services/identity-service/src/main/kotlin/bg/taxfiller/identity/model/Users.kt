package bg.taxfiller.identity.model

import bg.taxfiller.security.Role
import java.time.Instant
import java.util.UUID

/** When a one-time link was issued and when it stops working. */
data class TokenTimes(
    val createdAt: Instant,
    val expiresAt: Instant,
)

/** The password hash of an account without a password (made through Google): not an Argon2 hash, so nothing matches it. */
const val NO_PASSWORD = "!"

data class UserRecord(
    val id: UUID,
    val email: String,
    val emailVerified: Boolean,
    val passwordHash: String,
    val status: String,
    val failedLogins: Int,
    val lockedUntil: Instant?,
) {
    /** False for an account made through Google that never set a password, and for a deleted account. */
    val hasPassword: Boolean get() = passwordHash.startsWith("\$argon2")

    /** Locked by an admin, or for a while after failed sign-ins. */
    fun isLocked(now: Instant): Boolean = status == "locked" || (lockedUntil?.isAfter(now) ?: false)
}

/** The signed-in account as `GET /v1/users/me` shows it: the account, its roles and its tier (AC02). */
data class UserProfile(
    val user: UserRecord,
    val roles: Set<Role>,
    val tier: AccountTier,
)
