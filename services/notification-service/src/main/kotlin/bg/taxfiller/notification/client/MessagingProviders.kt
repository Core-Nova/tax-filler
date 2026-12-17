package bg.taxfiller.notification.client

import org.slf4j.LoggerFactory
import java.util.UUID

/** One push to the devices of one account. [data] holds the key and the app path only. */
data class PushMessage(
    val tokens: List<String>,
    val title: String,
    val body: String,
    val data: Map<String, String>,
)

/**
 * What the push provider said: [ticketId] for an accepted push, [rejectedTokens] for devices that are gone (the
 * service removes them), [accepted] false when nothing reached any device.
 */
data class PushResult(
    val accepted: Boolean,
    val ticketId: String?,
    val rejectedTokens: Set<String> = emptySet(),
    /** Token to the provider's ticket for it, for the receipts check later (O06). Empty when the provider has none. */
    val tickets: Map<String, String> = emptyMap(),
)

/**
 * Sends a push through a provider (Expo push for the React Native app). Implementations never log a token, a title
 * or a body, and throw on a provider failure so the delivery is retried.
 */
interface PushSender {
    fun send(message: PushMessage): PushResult
}

/**
 * A provider refused or could not take a message. [code] is a code (`http_503`, `rejected`), never the provider's text, a
 * number or a token. [retryable] false for a refusal that will not change (bad number, bad credentials): the delivery then
 * ends `failed` without retries; true (provider down, 429, 5xx) it is retried and ends `dead` after the last attempt.
 */
class ProviderFailureException(
    val code: String,
    val retryable: Boolean,
) : RuntimeException(code)

/** One text message. [phone] is used to deliver and never stored or logged. */
data class TextMessage(
    val phone: String,
    val text: String,
)

/** Sends an SMS through an aggregator. No provider is chosen yet; same rules as [PushSender]. Returns the provider id. */
interface SmsSender {
    fun send(message: TextMessage): String
}

/** Sends a Viber business message. No provider is chosen yet; same rules as [PushSender]. Returns the provider id. */
interface ViberSender {
    fun send(message: TextMessage): String
}

/** Where an account can be reached outside the app. Either may be unknown. Prints without its values, so it cannot leak into a log. */
data class ContactPoints(
    val email: String?,
    val phone: String?,
) {
    override fun toString(): String = "ContactPoints(email=${shown(email)}, phone=${shown(phone)})"

    private fun shown(value: String?): String = if (value == null) "none" else "set"
}

/**
 * identity-service could not be asked (down, slow, refused us or gave an answer we do not understand). It says nothing about
 * the account: the delivery is retried and never recorded as "has no address". [reason] is a code, never an address;
 * [silent] when no answer came at all (down or slow), as opposed to one we cannot use.
 */
class RecipientDirectoryUnavailableException(
    val reason: String,
    val silent: Boolean = false,
) : RuntimeException(reason)

/**
 * Looks up an account's e-mail address and phone number when a notice is sent (identity-service owns them). The
 * result is used for that one delivery and never stored, cached or logged. A null means the account has none; an
 * implementation that could not find out throws [RecipientDirectoryUnavailableException].
 */
fun interface RecipientDirectory {
    fun lookup(accountId: UUID): ContactPoints
}

/** For a run without identity-service (nothing configured): nobody has an address, so e-mail, SMS and Viber skip. */
class NoRecipientDirectory : RecipientDirectory {
    override fun lookup(accountId: UUID): ContactPoints = ContactPoints(null, null)
}

/** One push receipt: the provider's later word on a ticket. [error] is the provider's code (`DeviceNotRegistered`), never a text. */
data class PushReceipt(
    val ok: Boolean,
    val error: String? = null,
)

/** Asks the provider what became of earlier pushes. Throws on a provider failure; the sweep tries again later. */
fun interface PushReceipts {
    fun fetch(ticketIds: List<String>): Map<String, PushReceipt>
}

/** For local runs without a provider: every ticket was fine. */
class LogOnlyPushReceipts : PushReceipts {
    override fun fetch(ticketIds: List<String>): Map<String, PushReceipt> = ticketIds.associateWith { PushReceipt(true) }
}

/** Delivers nothing; for local runs without a provider. Logs that a push went by, nothing about it. */
class LogOnlyPushSender : PushSender {
    private val log = LoggerFactory.getLogger(LogOnlyPushSender::class.java)

    override fun send(message: PushMessage): PushResult {
        val id = "log-" + UUID.randomUUID()
        log.info("log-only push sender accepted a push devices={} providerId={}", message.tokens.size, id)
        return PushResult(true, id)
    }
}

/** Delivers nothing; the SMS channel until an aggregator is chosen. */
class LogOnlySmsSender : SmsSender {
    private val log = LoggerFactory.getLogger(LogOnlySmsSender::class.java)

    @Suppress("UNUSED_PARAMETER")
    override fun send(message: TextMessage): String {
        val id = "log-" + UUID.randomUUID()
        log.info("log-only sms sender accepted a message providerId={}", id)
        return id
    }
}

/** Delivers nothing; the Viber channel until a provider is chosen. */
class LogOnlyViberSender : ViberSender {
    private val log = LoggerFactory.getLogger(LogOnlyViberSender::class.java)

    @Suppress("UNUSED_PARAMETER")
    override fun send(message: TextMessage): String {
        val id = "log-" + UUID.randomUUID()
        log.info("log-only viber sender accepted a message providerId={}", id)
        return id
    }
}
