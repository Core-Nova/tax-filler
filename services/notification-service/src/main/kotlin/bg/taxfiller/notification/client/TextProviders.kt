package bg.taxfiller.notification.client

import com.fasterxml.jackson.databind.ObjectMapper
import org.slf4j.LoggerFactory
import java.io.IOException
import java.net.URI
import java.net.http.HttpClient
import java.net.http.HttpRequest
import java.net.http.HttpResponse
import java.time.Duration
import java.util.UUID
import java.util.concurrent.ConcurrentLinkedDeque

/**
 * The one HTTP call to a text provider (an SMS aggregator or a Viber business API; AF22): POST of a JSON body, answer
 * status and body. A provider's own format is mapped in a transport or a relay in front of it, so the senders stay
 * the same whichever vendor is chosen (an owner decision).
 */
fun interface TextTransport {
    fun post(body: String): Pair<Int, String>
}

/** POST to the configured provider URL (`NOTIFICATION_SMS_URL`, `NOTIFICATION_VIBER_URL`); the token is optional and never logged. */
class JdkTextTransport(
    private val url: String,
    private val token: String,
    private val http: HttpClient = HttpClient.newBuilder().connectTimeout(Duration.ofSeconds(TIMEOUT_SECONDS)).build(),
) : TextTransport {
    override fun post(body: String): Pair<Int, String> {
        val request =
            HttpRequest
                .newBuilder(URI.create(url))
                .timeout(Duration.ofSeconds(TIMEOUT_SECONDS))
                .header("Content-Type", "application/json")
                .header("Accept", "application/json")
                .apply { if (token.isNotBlank()) header("Authorization", "Bearer $token") }
                .POST(HttpRequest.BodyPublishers.ofString(body))
                .build()
        val response = http.send(request, HttpResponse.BodyHandlers.ofString())
        return response.statusCode() to response.body()
    }

    private companion object {
        const val TIMEOUT_SECONDS = 10L
    }
}

/**
 * Sends one text through a [TextTransport] as `{"channel","to","text"}` and reads `{"id"}` from the answer. 2xx with an id
 * is accepted; 408, 429, 5xx and a transport error are retryable failures; any other status, or a 2xx without an id,
 * is permanent. Failures carry a code only, never the number, the text or the provider's answer.
 */
class HttpTextProvider(
    private val channel: String,
    private val transport: TextTransport,
    private val json: ObjectMapper,
) {
    fun send(message: TextMessage): String {
        val body = json.writeValueAsString(mapOf("channel" to channel, "to" to message.phone, "text" to message.text))
        val (status, raw) =
            try {
                transport.post(body)
            } catch (e: IOException) {
                throw ProviderFailureException("provider_unreachable", true)
            } catch (e: InterruptedException) {
                Thread.currentThread().interrupt()
                throw ProviderFailureException("provider_unreachable", true)
            }
        if (status in RETRYABLE || status >= SERVER_ERROR) throw ProviderFailureException("http_$status", true)
        if (status !in HTTP_OK) throw ProviderFailureException("http_$status", false)
        return idOf(raw) ?: throw ProviderFailureException("provider_no_id", false)
    }

    private fun idOf(raw: String): String? =
        try {
            json
                .readTree(raw)
                .path("id")
                .asText("")
                .ifBlank { null }
        } catch (e: IOException) {
            null
        }

    private companion object {
        val HTTP_OK = 200..299
        val RETRYABLE = setOf(408, 429)
        const val SERVER_ERROR = 500
    }
}

/** SMS through the configured HTTP provider. */
class HttpSmsSender(
    private val provider: HttpTextProvider,
) : SmsSender {
    override fun send(message: TextMessage): String = provider.send(message)
}

/** Viber through the configured HTTP provider. */
class HttpViberSender(
    private val provider: HttpTextProvider,
) : ViberSender {
    override fun send(message: TextMessage): String = provider.send(message)
}

/**
 * Development sink (provider `dev`): keeps the last [CAPACITY] messages in memory, like Mailpit does for mail, and
 * nothing leaves the process. The log line carries the provider id and the text length only. The messages hold phone
 * numbers, so the sink is never exposed over HTTP; tests and a debugger read it.
 */
class DevSinkTextSender(
    private val channel: String,
) : SmsSender,
    ViberSender {
    private val log = LoggerFactory.getLogger(DevSinkTextSender::class.java)
    private val kept = ConcurrentLinkedDeque<TextMessage>()

    override fun send(message: TextMessage): String {
        kept.addLast(message)
        while (kept.size > CAPACITY) kept.pollFirst()
        val id = "dev-" + UUID.randomUUID()
        log.info("dev sink kept a {} message providerId={} length={}", channel, id, message.text.length)
        return id
    }

    fun messages(): List<TextMessage> = kept.toList()

    private companion object {
        const val CAPACITY = 200
    }
}
