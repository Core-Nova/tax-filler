package bg.taxfiller.conversation.model

import java.time.Instant
import java.util.UUID

/** One attachment the provider holds for a short time: its reference, type and size. Never its bytes. */
data class InboundAttachmentRef(
    val contentRef: String,
    val mimeType: String?,
    val sizeBytes: Long?,
)

/**
 * A provider message, read and checked (contract `InboundMail`). [from], [to], [subject] and [text] are personal
 * data: sealed when stored, never logged, never in events or history lines.
 */
data class InboundMessage(
    val providerMessageId: String,
    val inReplyTo: String?,
    val from: String,
    val to: List<String>,
    val subject: String?,
    val text: String?,
    val receivedAt: Instant,
    val attachments: List<InboundAttachmentRef>,
)

/** Reads the raw webhook body into an [InboundMessage]; 400 `validation_failed` naming the field when it is not one. */
fun interface InboundMailReader {
    fun read(body: ByteArray): InboundMessage
}

/** A webhook call as it came: the path token, the signature and time headers and the exact body bytes. */
class InboundCall(
    val mailboxToken: String,
    val signature: String?,
    val timestamp: String?,
    val body: ByteArray,
)

/** Where an inbound token leads: the mailbox and its firm. */
data class InboundRoute(
    val firmId: UUID,
    val mailboxId: UUID,
)
