package bg.taxfiller.conversation.model

import java.time.Instant
import java.util.UUID

/**
 * One attachment of a raw incoming mail, as the MIME parser found it: the bytes are handed to document-service and
 * then dropped; only the file id it answers is kept. [filename] is the sender's (personal data: never logged).
 */
class MailAttachment(
    val filename: String,
    val mimeType: String,
    val bytes: ByteArray,
)

/**
 * A raw RFC 5322 message read by [RawMailParser] (AF14). Addresses, [subject] and [text] are personal data: sealed when
 * stored, never logged, never in events or history lines. [messageId], [inReplyTo] and [references] are kept only
 * when they have the `<id@host>` shape (anything else is dropped, so a hostile header cannot reach an outgoing one).
 */
data class ParsedMail(
    val messageId: String?,
    val inReplyTo: String?,
    val references: List<String>,
    val from: String,
    val to: List<String>,
    val cc: List<String>,
    val deliveredTo: List<String>,
    val subject: String?,
    val text: String,
    val sentAt: Instant?,
    val attachments: List<MailAttachment>,
    /** Attachments left out for the limits (too many, too large): counted, never kept. */
    val skippedAttachments: Int = 0,
)

/** What the MIME parser takes: total size, parts, nesting, attachments and the text kept. */
data class MimeLimits(
    val maxBytes: Int,
    val maxParts: Int,
    val maxDepth: Int,
    val maxAttachments: Int,
    val maxAttachmentBytes: Int,
    val maxTextChars: Int,
    val maxHeaderChars: Int,
)

/** Reads a raw message; 400 `validation_failed` naming the part (`body`, `from`, `attachments`) and a code when it is not one we take. */
fun interface RawMailParser {
    fun parse(raw: ByteArray): ParsedMail
}

/** One raw message waiting at an inbound source, with the source's own id (to acknowledge it once taken). */
class RawMail(
    val sourceId: String,
    val bytes: ByteArray,
)

/**
 * Where raw incoming mail waits (AF14): Mailpit's HTTP API in development; in production the relay pushes to the signed
 * webhook instead, so its poller is off. [ack] removes messages that were taken (or refused for good).
 */
interface InboundMailSource {
    fun fetch(limit: Int): List<RawMail>

    fun ack(sourceIds: List<String>)
}

/** A client contact whose e-mail address matched a sender: the client group, the contact and (when the contact has one) the entity. */
data class SenderMatch(
    val clientId: UUID,
    val contactId: UUID,
    val entityId: UUID?,
)

/**
 * The firm's client contacts by e-mail address (practice-service keeps them). A miss, an ambiguous match (the address
 * belongs to contacts of more than one client) and an outage are all null: the mail then waits in triage unfiled.
 */
fun interface ContactDirectory {
    fun match(
        firmId: UUID,
        address: String,
    ): SenderMatch?
}

/** Where one attachment of an incoming message goes in document-service's firm files. */
data class AttachmentTarget(
    val firmId: UUID,
    val clientId: UUID?,
    val entityId: UUID?,
    /** Stable per message and attachment, so a retry or a second replica files the same file once. */
    val idempotencyKey: String,
)

/**
 * Files an attachment with document-service (`to_sort` without a client); the file id, or null when it was not taken (a
 * type or size document-service refuses, or the module is off for the firm). An outage throws
 * [bg.taxfiller.conversation.model.AttachmentStoreUnavailableException]: nothing is made and the mail comes again.
 */
fun interface AttachmentFiler {
    fun file(
        target: AttachmentTarget,
        attachment: MailAttachment,
    ): UUID?

    /**
     * The thread of the mail was filed to a client group: the file follows (client and entity set, AF14a). True when it
     * is there now (or there is nothing to move: the default); false when it could not be moved yet, so filing again
     * tries again. Never throws.
     */
    fun place(
        firmId: UUID,
        documentId: UUID,
        clientId: UUID,
        entityId: UUID?,
    ): Boolean = true
}

/** The DNS answers a custom domain is checked with; an unknown name is an empty list. */
interface DnsLookup {
    fun txt(name: String): List<String>

    fun cname(name: String): List<String>
}

/** The firm's mail settings (AF14): its address on our domain and, optionally, its own domain and how far its check got. */
data class FirmMailSettings(
    val firmId: UUID,
    val localPart: String,
    val displayName: String,
    val mailboxId: UUID?,
    val customDomain: String?,
    val customLocalPart: String?,
    val domainStatus: String,
    val dkimSelector: String?,
    val checkedAt: Instant?,
    val verifiedAt: Instant?,
    val checks: Map<String, Boolean>,
    val updatedAt: Instant,
    val updatedBy: String,
) {
    companion object {
        const val NONE = "none"
        const val PENDING = "pending"
        const val VERIFIED = "verified"
        const val FAILED = "failed"
    }
}

/** One DNS record the firm adds at its domain's provider, and whether the last check found it. */
data class DomainRecord(
    val purpose: String,
    val type: String,
    val name: String,
    val value: String,
    val found: Boolean?,
)

/** An attachment of an incoming message as kept on the message (`AttachmentRef`): document-service's file id, type and size. */
data class FiledAttachment(
    val documentId: UUID,
    val mimeType: String,
    val sizeBytes: Long,
)

/** The settings and the DNS records that go with them, as the routes answer them. */
data class FirmMailView(
    val settings: FirmMailSettings?,
    val address: String?,
    val fromAddress: String?,
    val records: List<DomainRecord>,
)
