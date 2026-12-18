package bg.taxfiller.identity.entity

import java.time.Instant
import java.util.UUID

/** One row of `approval_link` (AC07, V23): ids, hashes, the binding, counters and times. */
data class ApprovalLinkEntity(
    val id: UUID,
    val taxpayerId: UUID,
    val workspaceId: UUID,
    val caseId: UUID,
    val caseVersion: Int,
    val preparationId: UUID?,
    val tokenHash: String,
    val status: String,
    val expiresAt: Instant,
    val createdAt: Instant,
    val codeHash: String?,
    val codeExpiresAt: Instant?,
    val codeSentAt: Instant?,
    val codesSent: Int,
    val codeFailures: Int,
    val usedAt: Instant?,
)

/** A new link to store: only the token's hash. */
data class NewApprovalLinkEntity(
    val id: UUID,
    val taxpayerId: UUID,
    val workspaceId: UUID,
    val caseId: UUID,
    val caseVersion: Int,
    val preparationId: UUID?,
    val tokenHash: String,
    val expiresAt: Instant,
    val createdBy: UUID,
    val createdAt: Instant,
)
