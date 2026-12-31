package bg.taxfiller.practice.dto

import jakarta.validation.constraints.Size
import java.time.Instant
import java.util.UUID

/** `PoaText` (V45): the full text in both languages; the language in [governs] (Bulgarian) decides. */
data class PoaTextBody(
    val version: String,
    val governs: String,
    val bg: String,
    val en: String,
)

/** `PoaApproval` (V45): an approval, not a signature; [withFullText] false: given before the full text was shown. */
data class PoaApprovalBody(
    val signerName: String,
    val approvedAt: Instant,
    val withFullText: Boolean,
    val textVersion: String?,
    val contentHash: String?,
    val current: Boolean,
)

/** `PortalPoa` (AF59, V45): a power of attorney as the client's portal contact sees it. */
data class PortalPoaBody(
    val id: UUID,
    val clientId: UUID,
    val entityId: UUID?,
    val scope: String,
    val holderKind: String,
    val status: String,
    val documentId: UUID?,
    val text: PoaTextBody?,
    val contentHash: String?,
    val approval: PoaApprovalBody?,
    val withdrawnAt: Instant?,
    val canApprove: Boolean,
    val canWithdraw: Boolean,
)

/** `PortalPoaPage`: the powers of attorney of one client group sent to it, newest first. */
data class PortalPoaPage(
    val items: List<PortalPoaBody>,
)

/** `ApprovePoaRequest` (V45): the tick, the name typed, the hash of the text shown and a hash of the address. */
data class ApprovePoaRequest(
    val consent: Boolean? = null,
    @field:Size(max = 120) val signerName: String? = null,
    @field:Size(max = 64) val contentHash: String? = null,
    @field:Size(max = 64) val ipHash: String? = null,
)

/** `PoaCopy` (V45): the client's copy, a plain text file. */
data class PoaCopyBody(
    val poaId: UUID,
    val fileName: String,
    val mediaType: String,
    val document: String,
    val contentHash: String,
    val approvedAt: Instant,
    val withdrawnAt: Instant?,
)

/** `PoaTextView` (V45): the text and its approval for a member of the firm; [missing] names what the text still needs. */
data class PoaTextViewBody(
    val poaId: UUID,
    val text: PoaTextBody?,
    val contentHash: String?,
    val missing: List<String>,
    val approval: PoaApprovalBody?,
)
