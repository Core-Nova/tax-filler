package bg.taxfiller.conversation.mapper

import bg.taxfiller.conversation.model.FieldProblem
import bg.taxfiller.conversation.model.MailAttachment
import bg.taxfiller.conversation.model.MimeLimits
import bg.taxfiller.conversation.model.ParsedMail
import bg.taxfiller.conversation.model.PayloadTooLargeException
import bg.taxfiller.conversation.model.RawMailParser
import bg.taxfiller.conversation.model.ValidationFailedException
import jakarta.mail.MessagingException
import jakarta.mail.Multipart
import jakarta.mail.Part
import jakarta.mail.Session
import jakarta.mail.internet.AddressException
import jakarta.mail.internet.ContentType
import jakarta.mail.internet.InternetAddress
import jakarta.mail.internet.MimeMessage
import jakarta.mail.internet.MimeUtility
import jakarta.mail.internet.ParseException
import java.io.ByteArrayInputStream
import java.io.IOException
import java.io.InputStream
import java.nio.charset.Charset
import java.nio.charset.StandardCharsets
import java.util.Properties

/** What a walk over the parts collected: the first plain and HTML text, the attachments kept and the ones left out. */
private class Collected {
    var plain: String? = null
    var html: String? = null
    val attachments = mutableListOf<MailAttachment>()
    var skipped = 0
    var parts = 0
}

/**
 * [RawMailParser] over Jakarta Mail, defensive by default (AF14): the size first (413), then at most
 * [MimeLimits.maxParts] parts nested [MimeLimits.maxDepth] deep (400 `body` `too_complex`); a sender address is
 * required (400 `from`). Text parts are decoded in their declared charset (UTF-8, windows-1251, KOI8-R, ISO-8859-x:
 * whatever the JDK knows; an unknown one falls back to UTF-8 with replacement characters), the plain part preferred
 * over HTML (stripped to text). Attachments past the count or size limit are skipped and counted, not refused, so a
 * client's mail is never lost for a large scan. Header values lose control characters; message ids are kept only in
 * the `<left@right>` shape. Nothing of the message is logged.
 */
class MimeMailParser(
    private val limits: MimeLimits,
) : RawMailParser {
    private val session = Session.getInstance(Properties().apply { setProperty("mail.mime.address.strict", "false") })

    override fun parse(raw: ByteArray): ParsedMail {
        if (raw.size > limits.maxBytes) throw PayloadTooLargeException()
        val message =
            try {
                MimeMessage(session, ByteArrayInputStream(raw))
            } catch (_: MessagingException) {
                throw ValidationFailedException(BODY, INVALID)
            }
        val collected = Collected()
        try {
            walk(message, 0, collected)
        } catch (_: MessagingException) {
            throw ValidationFailedException(BODY, INVALID)
        } catch (_: IOException) {
            throw ValidationFailedException(BODY, INVALID)
        }
        return ParsedMail(
            messageId = messageIds(header(message, "Message-ID")).firstOrNull(),
            inReplyTo = messageIds(header(message, "In-Reply-To")).firstOrNull(),
            references = messageIds(header(message, "References")).takeLast(MAX_REFERENCES),
            from = sender(message),
            to = addresses(message, "To"),
            cc = addresses(message, "Cc"),
            deliveredTo = listOf("Delivered-To", "X-Original-To", "Envelope-To").flatMap { addresses(message, it) },
            subject = subject(message),
            text = text(collected),
            sentAt = runCatching { message.sentDate?.toInstant() }.getOrNull(),
            attachments = collected.attachments.toList(),
            skippedAttachments = collected.skipped,
        )
    }

    private fun walk(
        part: Part,
        depth: Int,
        collected: Collected,
    ) {
        collected.parts++
        if (collected.parts > limits.maxParts || depth > limits.maxDepth) throw ValidationFailedException(BODY, "too_complex")
        val type = contentType(part)
        if (type.match("multipart/*")) {
            val multipart = part.content as? Multipart ?: return
            for (i in 0 until multipart.count) walk(multipart.getBodyPart(i), depth + 1, collected)
            return
        }
        if (isAttachment(part, type)) {
            attachment(part, type, collected)
            return
        }
        when {
            type.match("text/plain") && collected.plain == null -> collected.plain = decode(part, type)
            type.match("text/html") && collected.html == null -> collected.html = decode(part, type)
            type.match("message/rfc822") -> attachment(part, type, collected)
            else -> Unit
        }
    }

    private fun isAttachment(
        part: Part,
        type: ContentType,
    ): Boolean {
        val disposition = runCatching { part.disposition }.getOrNull()
        if (Part.ATTACHMENT.equals(disposition, ignoreCase = true)) return true
        if (runCatching { part.fileName }.getOrNull() != null) return true
        return !(type.match("text/*") || type.match("message/rfc822") || type.match("multipart/*"))
    }

    private fun attachment(
        part: Part,
        type: ContentType,
        collected: Collected,
    ) {
        if (collected.attachments.size >= limits.maxAttachments) {
            collected.skipped++
            return
        }
        val bytes = readAtMost(part.inputStream, limits.maxAttachmentBytes)
        if (bytes == null) {
            collected.skipped++
            return
        }
        val name = runCatching { part.fileName?.let { MimeUtility.decodeText(it) } }.getOrNull()
        collected.attachments.add(MailAttachment(safeFilename(name), type.baseType.lowercase(), bytes))
    }

    private fun decode(
        part: Part,
        type: ContentType,
    ): String {
        val bytes = readAtMost(part.inputStream, limits.maxBytes) ?: return ""
        return String(bytes, charsetOf(type.getParameter("charset")))
    }

    private fun text(collected: Collected): String {
        val text = collected.plain ?: collected.html?.let(::htmlToText) ?: ""
        val clean = text.replace("\r\n", "\n").replace(CONTROL_IN_BODY, "").trim()
        return if (clean.length > limits.maxTextChars) clean.take(limits.maxTextChars) else clean
    }

    private fun sender(message: MimeMessage): String {
        val from = addresses(message, "From").firstOrNull() ?: throw ValidationFailedException(listOf(FieldProblem("from", "required")))
        return from
    }

    private fun addresses(
        message: MimeMessage,
        name: String,
    ): List<String> {
        val value = header(message, name) ?: return emptyList()
        return try {
            InternetAddress
                .parseHeader(value, false)
                .asSequence()
                .mapNotNull { it.address?.trim() }
                .filter { ADDRESS.matches(it) }
                .map { it.lowercase() }
                .distinct()
                .take(MAX_ADDRESSES)
                .toList()
        } catch (_: AddressException) {
            emptyList()
        }
    }

    private fun subject(message: MimeMessage): String? {
        val raw = header(message, "Subject") ?: return null
        val decoded = runCatching { MimeUtility.decodeText(MimeUtility.unfold(raw)) }.getOrDefault(raw)
        return decoded
            .replace(CONTROL, " ")
            .trim()
            .take(MAX_SUBJECT)
            .ifEmpty { null }
    }

    /** The first value of a header, unfolded and cut at [MimeLimits.maxHeaderChars]; null when absent or unreadable. */
    private fun header(
        message: MimeMessage,
        name: String,
    ): String? {
        val value = runCatching { message.getHeader(name, null) }.getOrNull() ?: return null
        return MimeUtility.unfold(value).take(limits.maxHeaderChars)
    }

    private fun contentType(part: Part): ContentType =
        try {
            ContentType(part.contentType ?: "text/plain")
        } catch (_: ParseException) {
            ContentType("application", "octet-stream", null)
        } catch (_: MessagingException) {
            ContentType("application", "octet-stream", null)
        }

    companion object {
        private const val BODY = "body"
        private const val INVALID = "invalid"
        private const val MAX_REFERENCES = 20
        private const val MAX_ADDRESSES = 50
        private const val MAX_SUBJECT = 300
        private const val MAX_FILENAME = 120
        private const val MAX_MESSAGE_ID = 250
        private val CONTROL = Regex("[\\p{Cntrl}]")
        private val CONTROL_IN_BODY = Regex("[\\x00-\\x08\\x0B\\x0C\\x0E-\\x1F\\x7F]")
        private val ADDRESS = Regex("^[^\\s@<>\"(),;:]{1,64}@[A-Za-z0-9.-]{1,253}$")
        private val MESSAGE_ID = Regex("<[A-Za-z0-9!#$%&'*+/=?^_`{|}~.\\-]{1,200}@[A-Za-z0-9.\\-\\[\\]:]{1,200}>")

        /** The `<left@right>` ids in a header value, in order; anything else in it is ignored. */
        fun messageIds(value: String?): List<String> =
            if (value == null) {
                emptyList()
            } else {
                MESSAGE_ID
                    .findAll(value)
                    .map { it.value }
                    .filter { it.length <= MAX_MESSAGE_ID }
                    .toList()
            }

        /** The declared charset if the JDK knows it (MIME names included: `windows-1251`, `koi8-r`), else UTF-8. */
        fun charsetOf(name: String?): Charset {
            val javaName = name?.trim()?.trim('"')?.let { MimeUtility.javaCharset(it) } ?: return StandardCharsets.UTF_8
            return runCatching { Charset.forName(javaName) }.getOrDefault(StandardCharsets.UTF_8)
        }

        /** A file name without paths or control characters, at most 120 characters; `attachment` when none is left. */
        fun safeFilename(name: String?): String {
            val base =
                name
                    .orEmpty()
                    .substringAfterLast('/')
                    .substringAfterLast('\\')
                    .replace(CONTROL, "")
                    .trim()
                    .trimStart('.')
            return base.take(MAX_FILENAME).ifEmpty { "attachment" }
        }

        /** Plain text of an HTML part: scripts and styles dropped, breaks kept, tags removed, the common entities decoded. */
        fun htmlToText(html: String): String =
            html
                .replace(Regex("(?is)<(script|style|head)[^>]*>.*?</\\1>"), "")
                .replace(Regex("(?i)<br\\s*/?>|</p>|</div>|</li>|</tr>"), "\n")
                .replace(Regex("<[^>]*>"), "")
                .replace("&nbsp;", " ")
                .replace("&lt;", "<")
                .replace("&gt;", ">")
                .replace("&quot;", "\"")
                .replace("&#39;", "'")
                .replace("&amp;", "&")
                .replace(Regex("[ \\t]+"), " ")
                .replace(Regex("\\n\\s*\\n\\s*\\n+"), "\n\n")

        /** At most [max] bytes of [input]; null when there are more (the caller skips or refuses the part). */
        fun readAtMost(
            input: InputStream,
            max: Int,
        ): ByteArray? =
            input.use {
                val bytes = it.readNBytes(max + 1)
                if (bytes.size > max) null else bytes
            }
    }
}
