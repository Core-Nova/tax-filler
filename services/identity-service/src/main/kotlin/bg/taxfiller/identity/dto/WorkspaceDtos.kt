package bg.taxfiller.identity.dto

/**
 * One of my workspaces (AC03): `kind` `solo` (my own, roles `owner`) or `firm` (firm role keys). `name` is null only for
 * an own workspace whose owner has no accountant display name. `active` marks the workspace my next token names as `ws`.
 */
data class WorkspaceDto(
    val id: String,
    val kind: String,
    val name: String?,
    val roles: List<String>,
    val createdAt: String,
    val active: Boolean,
)

data class WorkspacesDto(
    val items: List<WorkspaceDto>,
)
