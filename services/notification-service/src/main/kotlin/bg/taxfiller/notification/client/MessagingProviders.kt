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
)

/**
 * Sends a push through a provider (Expo push for the React Native app). Implementations never log a token, a title
 * or a body, and throw on a provider failure so the delivery is retried.
 */
interface PushSender {
    fun send(message: PushMessage): PushResult
}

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

/** Where an account can be reached outside the app. Either may be unknown. */
data class ContactPoints(
    val email: String?,
    val phone: String?,
)

/**
 * Looks up an account's e-mail address and phone number when a notice is sent (identity-service owns them). The
 * result is used for that one delivery and never stored or logged.
 */
fun interface RecipientDirectory {
    fun lookup(accountId: UUID): ContactPoints
}

/** Until identity-service serves contact points to services: nobody has an address, so e-mail, SMS and Viber skip. */
class NoRecipientDirectory : RecipientDirectory {
    override fun lookup(accountId: UUID): ContactPoints = ContactPoints(null, null)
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
