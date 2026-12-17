package bg.taxfiller.identity.model

import java.time.Instant
import java.util.UUID

/**
 * Where a managed client stands (AC06): [ACTIVE] in the workspace's custody, [ARCHIVED] kept but not worked on (no
 * custodian token), [CLAIMED] the client signed up with the claim link and owns the taxpayer now (the workspace works
 * under the grant the claim gave it).
 */
enum class ManagedClientStatus(
    val code: String,
) {
    ACTIVE("active"),
    ARCHIVED("archived"),
    CLAIMED("claimed"),
}

/**
 * A managed client as the workspace sees it: the taxpayer id, the accountant's label ([displayName], decrypted) and
 * whether a claim link went out. Never the contact address: it is kept only to send the link.
 */
data class ManagedClient(
    val taxpayerId: UUID,
    val workspaceId: UUID,
    val displayName: String,
    val status: ManagedClientStatus,
    val invited: Boolean,
    val createdAt: Instant,
    val archivedAt: Instant?,
    val claimedAt: Instant?,
)

/** A new managed client: the label and, optionally, the contact address (sent nothing until an invitation). */
data class NewManagedClient(
    val displayName: String,
    val email: String?,
)

/** A member's say in a workspace (AC03 roles of `workspace_member`): owners and preparers change, viewers read. */
data class WorkspaceSeat(
    val workspaceId: UUID,
    val role: WorkspaceRole,
) {
    val canChange: Boolean get() = role != WorkspaceRole.VIEWER
}

/** An open claim link (`client_claim`), locked for the sign-up that uses it. */
data class ClientClaim(
    val id: UUID,
    val taxpayerId: UUID,
    val emailHash: String,
    val expiresAt: Instant,
)

/** The sign-up with a claim link: the code from the mail and the new account's address, password and consent channel. */
data class ClaimSignUp(
    val code: String,
    val email: String,
    val password: String,
    val acceptedOn: ConsentChannel,
)

/** What a claim did: the new account (whose id is the taxpayer's) and the grant the workspace got (null: archived client). */
data class ClaimOutcome(
    val accountId: UUID,
    val grantId: UUID?,
)
