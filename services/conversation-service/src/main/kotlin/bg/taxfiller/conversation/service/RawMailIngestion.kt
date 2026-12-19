package bg.taxfiller.conversation.service

import bg.taxfiller.conversation.model.AttachmentFiler
import bg.taxfiller.conversation.model.AttachmentTarget
import bg.taxfiller.conversation.model.ContactDirectory
import bg.taxfiller.conversation.model.FeatureFlags
import bg.taxfiller.conversation.model.FiledAttachment
import bg.taxfiller.conversation.model.InboundAttachmentRef
import bg.taxfiller.conversation.model.InboundMessage
import bg.taxfiller.conversation.model.InboundRoute
import bg.taxfiller.conversation.model.ParsedMail
import bg.taxfiller.conversation.model.RawMailParser
import bg.taxfiller.conversation.model.RecordTables
import bg.taxfiller.conversation.model.SenderMatch
import bg.taxfiller.conversation.repository.FirmMailStore
import bg.taxfiller.conversation.repository.InboundMessages
import com.fasterxml.jackson.databind.ObjectMapper
import java.security.MessageDigest
import java.time.Clock
import java.util.HexFormat
import java.util.UUID

/** What became of one raw message. Codes only: the poller and the webhook log and count these, never the mail. */
enum class RawOutcome {
    /** Made a message (and triage item) in its firm. */
    TAKEN,

    /** Its Message-ID was taken before, or its mailbox is paused: nothing made. */
    REPEAT,

    /** No recipient is a firm address with `firm.mail` on and a mailbox set: nothing made. */
    UNROUTED,
}

/** The firm, mailbox and thread a raw message goes to. */
private data class RawRoute(
    val firmId: UUID,
    val mailboxId: UUID,
    val replyThreadId: UUID?,
)

/** The storage raw intake shares with the webhook: settings and headers, the intake keys, records, the webhook's service. */
class RawMailStorage(
    val store: FirmMailStore,
    val messages: InboundMessages,
    val records: RecordStore,
    val inbound: InboundMailService,
    val json: ObjectMapper,
)

/** Who a raw message is for and from, and where its attachments go: the reply addresses, the contacts, the filer. */
class RawMailMatching(
    val addresses: FirmMailAddresses,
    val directory: ContactDirectory,
    val filer: AttachmentFiler,
)

/** What raw intake works with: parser, storage, matching and the flags. */
class RawMailParts(
    val parser: RawMailParser,
    storage: RawMailStorage,
    matching: RawMailMatching,
    val flags: FeatureFlags,
) {
    val addresses = matching.addresses
    val directory = matching.directory
    val filer = matching.filer
    val store = storage.store
    val messages = storage.messages
    val records = storage.records
    val inbound = storage.inbound
    val json = storage.json
}

/**
 * Raw incoming mail (AF14), from the Mailpit poller or the relay's signed webhook. Parsed (limits in [RawMailParser]),
 * routed by its recipients: a reply address `<slug>+r-<token>@<domain>` names firm and thread, `<slug>@<domain>` the
 * firm, a verified custom domain its firm; the firm needs `firm.conversation` and `firm.mail` on and a mailbox in its
 * settings. Idempotent by Message-ID (a message without one is keyed by the SHA-256 of its bytes). The thread is the
 * one its In-Reply-To or References (newest first) were seen in, else the reply address's, else a new one. A new
 * thread's sender is matched to a client contact through practice-service: a match files the thread and its triage
 * item to that client (and the contact's entity); an unknown sender makes an unfiled triage item. Attachments go to
 * document-service's firm files before the transaction (the client's folder, else `to_sort`), with keys stable per
 * message so a retry files nothing twice; only their ids, types and sizes are kept. The rest is the webhook's rules.
 */
class RawMailIngestion(
    private val transactions: FirmTransactions,
    private val parts: RawMailParts,
    private val clock: Clock,
) {
    fun ingest(raw: ByteArray): RawOutcome {
        val mail = parts.parser.parse(raw)
        val route = route(mail) ?: return RawOutcome.UNROUTED
        val messageId = mail.messageId ?: "<${sha256(raw)}@no-message-id.invalid>"
        val known = transactions.inFirm(route.firmId) { knownThread(route, mail, messageId) }
        if (known.repeat) return RawOutcome.REPEAT
        val threadId = known.threadId ?: route.replyThreadId
        val match = if (known.clientId == null) parts.directory.match(route.firmId, mail.from) else null
        val clientId = known.clientId ?: match?.clientId
        val filed = file(route.firmId, clientId, match, messageId, mail)
        val hint =
            ThreadHint(
                threadId = threadId,
                match = match,
                attachmentsJson = parts.json.writeValueAsString(filed.map { it.toMap() }),
                filed = filed.filterIsInstance<Filing.Done>().map { it.attachment },
                afterTaken = { thread -> remember(route.firmId, thread, messageId, mail) },
                answers = listOfNotNull(mail.inReplyTo) + mail.references.reversed(),
            )
        val taken = parts.inbound.takeRouted(InboundRoute(route.firmId, route.mailboxId), message(messageId, mail, filed.size), hint)
        return if (taken) RawOutcome.TAKEN else RawOutcome.REPEAT
    }

    private fun route(mail: ParsedMail): RawRoute? = (mail.to + mail.cc + mail.deliveredTo).distinct().firstNotNullOfOrNull { routeOf(it) }

    private fun routeOf(address: String): RawRoute? {
        val recipient = parts.addresses.recipient(address)
        val (firmId, threadId) =
            transactions.withoutFirm {
                when {
                    recipient?.replyToken != null ->
                        parts.store
                            .replyRoute(FirmMailAddresses.hashOf(recipient.replyToken))
                            ?.takeIf { parts.store.firmByLocalPart(recipient.localPart) == it.firmId }
                            ?.let { it.firmId to it.threadId }
                    recipient != null -> parts.store.firmByLocalPart(recipient.localPart)?.let { it to null }
                    else -> parts.store.firmByDomain(parts.addresses.domainOf(address))?.let { it to null }
                }
            } ?: return null
        if (!on(firmId)) return null
        val mailboxId =
            transactions.inFirm(firmId) {
                parts.store
                    .settings(firmId)
                    ?.mailboxId
                    ?.takeIf { parts.records.reader.find(RecordTables.MAILBOX, firmId, it) != null }
            } ?: return null
        return RawRoute(firmId, mailboxId, threadId)
    }

    private fun on(firmId: UUID): Boolean =
        parts.flags.enabled(FeatureFlags.CONVERSATION, firmId.toString(), emptySet()) &&
            parts.flags.enabled(FeatureFlags.MAIL, firmId.toString(), emptySet())

    /** In the firm: whether [messageId] was taken, and the thread (and its client) the headers lead to. */
    private fun knownThread(
        route: RawRoute,
        mail: ParsedMail,
        messageId: String,
    ): KnownThread {
        if (parts.messages.find(route.firmId, messageId) != null) return KnownThread(true, null, null)
        val ids = listOfNotNull(mail.inReplyTo) + mail.references.reversed()
        val threadId =
            ids.firstNotNullOfOrNull { parts.store.threadOf(route.firmId, it) ?: parts.messages.find(route.firmId, it)?.threadId }
                ?: route.replyThreadId
        val clientId = threadId?.let { parts.records.reader.find(RecordTables.THREAD, route.firmId, it) }?.clientId
        return KnownThread(false, threadId, clientId)
    }

    private fun file(
        firmId: UUID,
        clientId: UUID?,
        match: SenderMatch?,
        messageId: String,
        mail: ParsedMail,
    ): List<Filing> =
        mail.attachments.mapIndexed { index, attachment ->
            val key = sha256("$firmId|$messageId|$index".toByteArray())
            val target = AttachmentTarget(firmId, clientId, match?.entityId.takeIf { clientId == match?.clientId }, key)
            val id = parts.filer.file(target, attachment)
            if (id == null) {
                Filing.NotFiled(attachment.mimeType, attachment.bytes.size.toLong())
            } else {
                Filing.Done(FiledAttachment(id, attachment.mimeType, attachment.bytes.size.toLong()))
            }
        }

    private fun remember(
        firmId: UUID,
        threadId: UUID,
        messageId: String,
        mail: ParsedMail,
    ) {
        val now = clock.instant()
        parts.store.addHeader(firmId, messageId, threadId, FirmMailEnvelope.IN, now)
        mail.inReplyTo?.let { parts.store.addHeader(firmId, it, threadId, FirmMailEnvelope.IN, now) }
    }

    private fun message(
        messageId: String,
        mail: ParsedMail,
        attachments: Int,
    ): InboundMessage =
        InboundMessage(
            providerMessageId = messageId,
            inReplyTo = null,
            from = mail.from,
            to = mail.to,
            subject = mail.subject,
            text = mail.text,
            receivedAt = clock.instant(),
            attachments = List(attachments) { InboundAttachmentRef(FILED, null, null) },
        )

    private class KnownThread(
        val repeat: Boolean,
        val threadId: UUID?,
        val clientId: UUID?,
    )

    /** One attachment's fate: filed with document-service, or refused there (kept as type and size only). */
    private sealed interface Filing {
        fun toMap(): Map<String, Any?>

        class Done(
            val attachment: FiledAttachment,
        ) : Filing {
            override fun toMap() =
                mapOf(
                    "documentId" to attachment.documentId.toString(),
                    "mimeType" to attachment.mimeType,
                    "sizeBytes" to attachment.sizeBytes,
                )
        }

        class NotFiled(
            val mimeType: String,
            val sizeBytes: Long,
        ) : Filing {
            override fun toMap() = mapOf("documentId" to null, "mimeType" to mimeType, "sizeBytes" to sizeBytes, "status" to "not_filed")
        }
    }

    private companion object {
        const val FILED = "document"

        fun sha256(bytes: ByteArray): String = HexFormat.of().formatHex(MessageDigest.getInstance("SHA-256").digest(bytes))
    }
}
