package bg.taxfiller.identity.model

import java.time.Instant
import java.util.UUID

/**
 * The kind of a workspace (AC03, table `workspace`): [FIRM] is an accountancy firm (AX04; the workspace has the firm's
 * id), [SOLO] an accountant's own workspace (one per account on the accountant tier).
 */
enum class WorkspaceKind(
    val code: String,
) {
    SOLO("solo"),
    FIRM("firm"),
    ;

    companion object {
        fun of(code: String): WorkspaceKind = entries.first { it.code == code }
    }
}

/**
 * The roles of a solo workspace's members (`workspace_member.role`). Only [OWNER] is given today. A firm's members hold
 * firm role keys instead (A-AX-1: owner maps to partner, preparer to accountant, viewer to read-only).
 */
enum class WorkspaceRole(
    val code: String,
) {
    OWNER("owner"),
    PREPARER("preparer"),
    VIEWER("viewer"),
    ;

    companion object {
        /** The role with this code, or null for an unknown one. */
        fun of(code: String): WorkspaceRole? = entries.firstOrNull { it.code == code }
    }
}

/**
 * A workspace the person belongs to: their own one (roles `owner`), or a firm in which they are an active member (firm
 * role keys). [name] is null only for an own workspace whose owner has no accountant display name. [active] marks the
 * workspace their next access token names as `ws`.
 */
data class MyWorkspace(
    val id: UUID,
    val kind: WorkspaceKind,
    val name: String?,
    val roles: Set<String>,
    val createdAt: Instant,
    val active: Boolean,
)
