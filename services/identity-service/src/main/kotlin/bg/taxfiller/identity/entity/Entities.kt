package bg.taxfiller.identity.entity

import java.time.Instant
import java.util.UUID

/** One row of app_user joined with whether a confirmed second factor exists. */
data class AdminUserEntity(
    val id: UUID,
    val email: String,
    val emailVerified: Boolean,
    val status: String,
    val lockedUntil: Instant?,
    val createdAt: Instant,
    val lastSignInAt: Instant?,
    val mfaEnabled: Boolean,
    /** GS12: the account has a password (an account made through Google may not). */
    val passwordSet: Boolean = true,
    /** GS12: Google is linked; never the subject id. */
    val googleLinked: Boolean = false,
)

/** One row of user_totp. */
data class TotpEntity(
    val userId: UUID,
    val secretCipher: String,
    val confirmed: Boolean,
    val lastStep: Long?,
    val failedAttempts: Int,
    val lockedUntil: Instant?,
)

/** One row of recovery_code. */
data class RecoveryCodeEntity(
    val id: UUID,
    val userId: UUID,
    val codeHash: String,
)
