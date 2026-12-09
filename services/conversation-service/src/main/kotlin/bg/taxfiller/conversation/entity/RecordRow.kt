package bg.taxfiller.conversation.entity

import java.time.Instant
import java.util.UUID

/** A row of one of the record tables (they share one shape); [data] is the JSON text of the `data` column. */
data class RecordRow(
    val id: UUID,
    val firmId: UUID,
    val clientId: UUID?,
    val version: Int,
    val status: String,
    val data: String,
    val createdAt: Instant,
    val updatedAt: Instant,
)

/** A row of `sealed_content`: the personal fields of one record, as JSON sealed with key [keyId]. */
data class SealedRow(
    val firmId: UUID,
    val recordType: String,
    val recordId: UUID,
    val keyId: String,
    val payload: String,
)

/** A row of `mailbox_token`: the SHA-256 (hex) of a mailbox's inbound token, never the token itself. */
data class MailboxTokenRow(
    val tokenHash: String,
    val firmId: UUID,
    val mailboxId: UUID,
)

/**
 * A row of `inbound_message`: one provider message taken in, by the provider's id (repeats are ignored), with what it
 * made and the provider's references to its attachments (JSON; the bytes go to document-service later).
 */
data class InboundMessageRow(
    val firmId: UUID,
    val providerMessageId: String,
    val mailboxId: UUID,
    val threadId: UUID,
    val messageId: UUID,
    val triageItemId: UUID,
    val attachments: String,
    val receivedAt: Instant,
)

/**
 * A row of `comment`: who wrote it on which record ([record], `service:type:id`), the record's client group when it
 * was written, the mentioned account ids, and its times. The text is sealed in `sealed_content`, never here.
 */
data class CommentRow(
    val id: UUID,
    val firmId: UUID,
    val record: String,
    val clientId: UUID?,
    val authorId: String,
    val mentions: List<String>,
    val version: Int,
    val createdAt: Instant,
    val editedAt: Instant?,
    val deletedAt: Instant?,
)
