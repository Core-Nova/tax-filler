package bg.taxfiller.identity.dto

/**
 * A taxpayer (AC01): `kind` `self` (my own; `ownerUserId` is my account and equals `id`) or `managed` (held by
 * `workspaceId`; `claimedBy` once the client has an account of their own). Ids and times only.
 */
data class TaxpayerDto(
    val id: String,
    val kind: String,
    val ownerUserId: String?,
    val workspaceId: String?,
    val claimedBy: String?,
    val createdAt: String,
    val archivedAt: String?,
)
