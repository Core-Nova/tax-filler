package bg.taxfiller.notification.client

import com.fasterxml.jackson.databind.JsonNode
import com.fasterxml.jackson.databind.ObjectMapper
import java.net.URI
import java.net.http.HttpClient
import java.net.http.HttpRequest
import java.net.http.HttpResponse
import java.time.Duration

/** The HTTP call to Expo's push API, behind an interface so the sender is tested without the network. */
fun interface ExpoTransport {
    /** Posts [body] (JSON) and returns the status code and the response body. */
    fun post(body: String): Pair<Int, String>
}

/** POST to Expo's push API (`.../push/send`, and `.../push/getReceipts` for receipts); the access token (`EXPO_ACCESS_TOKEN`) is optional, never logged. */
class HttpExpoTransport(
    private val url: String,
    private val accessToken: String,
    private val http: HttpClient = HttpClient.newBuilder().connectTimeout(Duration.ofSeconds(TIMEOUT_SECONDS)).build(),
) : ExpoTransport {
    override fun post(body: String): Pair<Int, String> {
        val request =
            HttpRequest
                .newBuilder(URI.create(url))
                .timeout(Duration.ofSeconds(TIMEOUT_SECONDS))
                .header("Content-Type", "application/json")
                .header("Accept", "application/json")
                .apply { if (accessToken.isNotBlank()) header("Authorization", "Bearer $accessToken") }
                .POST(HttpRequest.BodyPublishers.ofString(body))
                .build()
        val response = http.send(request, HttpResponse.BodyHandlers.ofString())
        return response.statusCode() to response.body()
    }

    private companion object {
        const val TIMEOUT_SECONDS = 10L
    }
}

/** What Expo's receipts endpoint is derived from: the same host and path as the send URL, `send` replaced by `getReceipts`. */
fun expoReceiptsUrl(sendUrl: String): String = sendUrl.removeSuffix("/send") + "/getReceipts"

/** A push the provider did not take (HTTP error or no device reached). Carries no token and no provider text. */
class PushProviderException(
    code: String,
) : RuntimeException(code)

/**
 * Expo push for the React Native app: one message per device token (at most 100 per request, Expo's limit), title and
 * body from the catalogue and data with the key and the app path. Devices Expo reports as `DeviceNotRegistered` come
 * back as rejected so they are removed; the ticket of each accepted message is returned for the receipts check. An HTTP
 * error (429 included) throws, so the delivery is retried with the usual backoff.
 */
class ExpoPushSender(
    private val transport: ExpoTransport,
    private val json: ObjectMapper,
) : PushSender {
    override fun send(message: PushMessage): PushResult {
        val rejected = mutableSetOf<String>()
        val tickets = linkedMapOf<String, String>()
        message.tokens.chunked(MAX_PER_REQUEST).forEach { chunk ->
            val body = json.writeValueAsString(chunk.map { payload(it, message) })
            val (status, raw) = transport.post(body)
            if (status !in HTTP_OK) throw PushProviderException("expo_http_$status")
            collect(chunk, json.readTree(raw).path("data"), tickets, rejected)
        }
        return PushResult(tickets.isNotEmpty(), tickets.values.firstOrNull(), rejected, tickets)
    }

    private fun payload(
        token: String,
        message: PushMessage,
    ) = mapOf("to" to token, "title" to message.title, "body" to message.body, "data" to message.data, "sound" to "default")

    private fun collect(
        chunk: List<String>,
        answers: JsonNode,
        tickets: MutableMap<String, String>,
        rejected: MutableSet<String>,
    ) {
        chunk.forEachIndexed { index, token ->
            val ticket = answers.path(index)
            val id = ticket.path("id").asText(null)
            if (ticket.path("status").asText() == "ok" && id != null) {
                tickets[token] = id
            } else if (ticket.path("details").path("error").asText() == DEVICE_GONE) {
                rejected += token
            }
        }
    }

    private companion object {
        val HTTP_OK = 200..299
        const val DEVICE_GONE = "DeviceNotRegistered"
        const val MAX_PER_REQUEST = 100
    }
}

/**
 * Expo's receipts: `POST getReceipts {ids}` answers `{data: {<ticketId>: {status, details: {error}}}}`. A ticket that is
 * not in the answer (not ready yet) is simply absent from the result. Codes only; no token, no provider text.
 */
class ExpoPushReceipts(
    private val transport: ExpoTransport,
    private val json: ObjectMapper,
) : PushReceipts {
    override fun fetch(ticketIds: List<String>): Map<String, PushReceipt> {
        val out = mutableMapOf<String, PushReceipt>()
        ticketIds.chunked(MAX_PER_REQUEST).forEach { chunk ->
            val (status, raw) = transport.post(json.writeValueAsString(mapOf("ids" to chunk)))
            if (status !in HTTP_OK) throw PushProviderException("expo_http_$status")
            json.readTree(raw).path("data").properties().forEach { (id, receipt) ->
                val ok = receipt.path("status").asText() == "ok"
                out[id] = PushReceipt(ok, if (ok) null else receipt.path("details").path("error").asText("unknown"))
            }
        }
        return out
    }

    private companion object {
        val HTTP_OK = 200..299
        const val MAX_PER_REQUEST = 1000
    }
}
