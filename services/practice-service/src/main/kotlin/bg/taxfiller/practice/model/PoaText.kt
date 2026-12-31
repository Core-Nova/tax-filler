package bg.taxfiller.practice.model

import java.security.MessageDigest
import java.time.Instant
import java.time.LocalDate
import java.util.HexFormat
import java.util.UUID

/** SHA-256 as lower-case hex of [text] in UTF-8: how this service fixes a text somebody approved. */
fun sha256Hex(text: String): String =
    HexFormat.of().formatHex(MessageDigest.getInstance("SHA-256").digest(text.toByteArray(Charsets.UTF_8)))

/**
 * The full text of a power of attorney (V45) in Bulgarian, which governs, and in English, from template [version].
 * [hash] is over the Bulgarian text, an empty line and the English text, so a reader with a copy can work it out.
 */
data class PoaText(
    val version: String,
    val bg: String,
    val en: String,
) {
    val hash: String get() = sha256Hex("$bg\n\n$en")
}

/** What the text of a power of attorney says: the parties, the authority ([scope]), what it allows and until when. */
data class PoaFacts(
    val principalName: String,
    val principalKind: String,
    /** The register number of a company, sole trader or association; a person's identifier is never put here. */
    val principalRegisterId: String?,
    val firm: FirmLegalDetails,
    /** The member who holds the power, by name, or null when the firm does. */
    val holderName: String?,
    val scope: String,
    val capabilities: List<String>,
    val expiresOn: LocalDate?,
)

/** An approval of a power of attorney's text as kept: who, when, and the very text (V45). Never changed after. */
data class PoaApproval(
    val id: UUID,
    val firmId: UUID,
    val poaId: UUID,
    val signerId: String,
    val signerName: String,
    val text: PoaText,
    val contentHash: String,
    val factsHash: String,
    val ipHash: String?,
    val approvedAt: Instant,
)

/**
 * An approval as its readers see it. [withFullText] false: given before the full text was shown (AF59), so there is no
 * text on record; [current] false: the power says something else now than what was approved (a renewed term).
 */
data class PoaApprovalView(
    val signerName: String,
    val approvedAt: Instant,
    val withFullText: Boolean,
    val textVersion: String?,
    val contentHash: String?,
    val current: Boolean,
)

/** What a portal contact sends to approve the text of a power of attorney (V45). */
data class PoaApproveCommand(
    val signerName: String?,
    val consent: Boolean?,
    val contentHash: String?,
    val ipHash: String?,
)

/** A power of attorney as the client's portal contact sees it, with the full text to read and what they may do now. */
data class PortalPoa(
    val id: UUID,
    val clientId: UUID,
    val entityId: UUID?,
    val scope: String,
    val holderKind: String,
    val status: String,
    val documentId: UUID?,
    /** Null while the firm's details or the record are not complete enough to write the text. */
    val text: PoaText?,
    val approval: PoaApprovalView?,
    val withdrawnAt: Instant?,
    val canApprove: Boolean,
    val canWithdraw: Boolean,
)

/** The text of a power of attorney and its approval, as a member of the firm reads them; [missing] says why there is no text yet. */
data class PoaTextView(
    val poaId: UUID,
    val text: PoaText?,
    val missing: List<String>,
    val approval: PoaApprovalView?,
)

/** The copy a client keeps: the approved text with the approval's own data, as one plain text. */
data class PoaCopy(
    val poaId: UUID,
    val fileName: String,
    val document: String,
    val contentHash: String,
    val approvedAt: Instant,
    val withdrawnAt: Instant?,
)
