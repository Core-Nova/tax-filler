package bg.taxfiller.identity.entity

import java.time.Instant
import java.util.UUID

/**
 * One row of `managed_client` (AC06, V22) with its taxpayer's `archived_at`. The label and the address are still
 * encrypted here; the service decrypts the label and never reads the address back except to send the claim link.
 */
data class ManagedClientEntity(
    val taxpayerId: UUID,
    val workspaceId: UUID,
    val displayNameCipher: String,
    val emailCipher: String?,
    val emailHash: String?,
    val createdAt: Instant,
    val invitedAt: Instant?,
    val claimedAt: Instant?,
    val archivedAt: Instant?,
)

/** A managed client to store: its new taxpayer id, the workspace, the encrypted label and (optionally) address. */
data class NewManagedClientEntity(
    val taxpayerId: UUID,
    val workspaceId: UUID,
    val displayNameCipher: String,
    val emailCipher: String?,
    val emailHash: String?,
    val createdBy: UUID,
    val createdAt: Instant,
)

/** A claim link to store (`client_claim`): only hashes of the code and the address. */
data class NewClientClaimEntity(
    val id: UUID,
    val taxpayerId: UUID,
    val emailHash: String,
    val codeHash: String,
    val expiresAt: Instant,
    val createdBy: UUID,
    val createdAt: Instant,
)
