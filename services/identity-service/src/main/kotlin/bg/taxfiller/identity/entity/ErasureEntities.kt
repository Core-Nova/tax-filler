package bg.taxfiller.identity.entity

import java.time.Instant
import java.util.UUID

/**
 * The columns of app_user that account deletion needs. The address only as its SHA-256 [emailHash] (read before the
 * tombstone replaces it), to find the firm invitations sent to it.
 */
data class DeletableAccountEntity(
    val id: UUID,
    val passwordHash: String,
    val status: String,
    val lockedUntil: Instant?,
    val deletedAt: Instant?,
    val emailHash: String,
)

/** One row of user_erasure. */
data class ErasureConfirmationEntity(
    val service: String,
    val confirmedAt: Instant,
)
