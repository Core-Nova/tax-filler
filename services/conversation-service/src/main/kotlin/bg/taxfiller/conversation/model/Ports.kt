package bg.taxfiller.conversation.model

import com.fasterxml.jackson.databind.JsonNode
import com.fasterxml.jackson.databind.node.ObjectNode
import java.util.UUID

/**
 * The contract shape of each record type's `data`: checks a merged edit against the type's `*Data` schema and returns
 * it normalised (known fields only, nulls left out). Throws [ValidationFailedException].
 */
fun interface RecordDataShape {
    fun normalise(
        type: String,
        data: JsonNode,
    ): ObjectNode
}

/** The active firm (`ws`) of the request being served, for code that runs before the handler (the record loader). */
fun interface ActiveFirmSource {
    fun current(): UUID?
}

/** Feature flags read through the shared flag client (libs/flags). [firmId] is the targeting key, [roles] the firm roles. */
fun interface FeatureFlags {
    fun enabled(
        key: String,
        firmId: String?,
        roles: Set<String>,
    ): Boolean

    companion object {
        /** The flag the whole service sits behind; off, every `/v1` route answers 404. */
        const val CONVERSATION = "firm.conversation"

        /** Client feedback (AF43): ratings after a filed job or a firm reply; off, no request is made and its routes answer 404. */
        const val FEEDBACK = "firm.feedback"

        /** The firm inbox tools (AF37): waiting on the client, first-reply SLA, assignment to members only; off, none of them exist. */
        const val INBOX_TOOLS = "firm.inbox_tools"

        /** Thread states (AF13): unread per member, who owes the next answer, response-time target; off, none of them exist. */
        const val THREAD_STATES = "firm.thread_states"

        /** Threads in the firm search (AX12): a thread announces its kind, client group and state to the search feed; off, none is sent. */
        const val CONVERSATION_SEARCH = "firm.conversation_search"

        /** Firm e-mail in and out (AF14): firm address and custom domain, raw inbound mail, attachments filed, threaded replies. */
        const val MAIL = "firm.mail"

        /** Live chat (AF15): read markers of both sides, the live chat events, a push to the lead when a client writes. */
        const val LIVE_CHAT = "firm.live_chat"

        /** The individual client's return documents (AF58): "Ask about this" names the line a chat message is about; off, `about` is ignored and never returned. */
        const val RETURN_DOCUMENTS = "portal.return_documents"
    }
}

/**
 * Seals the personal fields of a record (subjects, addresses, bodies) with AES-GCM under the body key from config.
 * The associated data binds a value to its firm, record type and id, so a sealed value copied elsewhere fails to
 * open. Never logs or reports a value.
 */
interface BodyCipher {
    /** The key id new values are sealed with (the re-seal job moves every other id to it, P07). */
    val activeKeyId: String

    /** The sealed form of [plaintext] and the id of the key it was sealed with. */
    fun seal(
        plaintext: String,
        binding: String,
    ): SealedValue

    fun open(
        value: SealedValue,
        binding: String,
    ): String

    /**
     * A keyed index of [value] (hex HMAC-SHA256 under a key derived from the active body key), so an exact value can
     * be found without storing it. Rows written before a rotation keep the index of their old key until the re-seal job
     * recomputes it (P07); a search matches [indexes].
     */
    fun index(value: String): String

    /** The index of [value] under every configured key, the active one first: what a search matches during a rotation. */
    fun indexes(value: String): List<String>
}

/** A sealed value: the key id and base64 of IV and ciphertext. */
data class SealedValue(
    val keyId: String,
    val payload: String,
)

/** Checks the provider's signature of an inbound webhook call over the exact bytes it sent. */
fun interface InboundSignature {
    /** Whether [signature] (hex HMAC-SHA256 of `timestamp`, a dot and [body]) is the provider's. */
    fun valid(
        timestamp: String,
        body: ByteArray,
        signature: String?,
    ): Boolean
}

/**
 * One e-mail the firm sends from its own mailbox ([from]): recipients, subject and text are personal data, handed to
 * the sender and never logged. [messageId] is the mail record's own `Message-ID`, so a provider can drop a repeat.
 * A mail's attachments (document-service ids) are not attached yet: fetching their bytes is a later item.
 */
data class OutgoingMail(
    val messageId: String,
    val from: String,
    val to: List<String>,
    val cc: List<String>,
    val subject: String,
    val body: String,
    val inReplyTo: String? = null,
    /** AF14: the thread's earlier `Message-ID`s, oldest first (empty: no `References` header). */
    val references: List<String> = emptyList(),
    /** AF14: the thread's reply address (`<slug>+r-<token>@<domain>`), so the client's answer finds its thread. */
    val replyTo: String? = null,
    /** AF14: the display name of [from] (the firm's own name, never a person's). */
    val fromName: String? = null,
)

/**
 * Sends the firm's own e-mail to its clients (the approved exception: notification-service sends every system notice,
 * this service the firm's correspondence). SMTP to Mailpit locally; a fake in tests. Throws [MailUnavailableException]
 * when the mail server cannot take it (nothing was sent).
 */
fun interface MailSender {
    /**
     * Hands [mail] over and answers the provider's id of the message, which its delivery events will name (SMTP: the
     * [OutgoingMail.messageId] set here; an API provider: the id it gives back).
     */
    fun send(mail: OutgoingMail): String
}

/**
 * The names a template's placeholders take for one client group: `client` (the group's name) and `entity` (the
 * entity's), read from practice-service with the caller's token, so practice decides who may read them. A name it does
 * not give (refused, not found, unavailable) is left out and its placeholder stays in the text for the author.
 */
fun interface ClientNames {
    fun names(
        clientId: UUID,
        entityId: UUID?,
        bearerToken: String?,
    ): Map<String, String>
}
