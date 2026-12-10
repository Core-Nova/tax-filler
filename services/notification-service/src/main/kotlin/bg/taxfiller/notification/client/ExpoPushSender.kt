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

/** POST to `https://exp.host/--/api/v2/push/send`; the access token (`EXPO_ACCESS_TOKEN`) is optional, never logged. */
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

/** A push the provider did not take (HTTP error or no device reached). Carries no token and no provider text. */
class PushProviderException(
    code: String,
) : RuntimeException(code)

/**
 * Expo push for the React Native app: one message per device token, title and body from the catalogue and data with
 * the key and the app path. Devices Expo reports as `DeviceNotRegistered` come back as rejected so they are removed.
 */
class ExpoPushSender(
    private val transport: ExpoTransport,
    private val json: ObjectMapper,
) : PushSender {
    override fun send(message: PushMessage): PushResult {
        val body =
            json.writeValueAsString(
                message.tokens.map {
                    mapOf("to" to it, "title" to message.title, "body" to message.body, "data" to message.data, "sound" to "default")
                },
            )
        val (status, raw) = transport.post(body)
        if (status !in HTTP_OK) throw PushProviderException("expo_http_$status")
        val tickets = json.readTree(raw).path("data")
        return result(message.tokens, tickets)
    }

    private fun result(
        tokens: List<String>,
        tickets: JsonNode,
    ): PushResult {
        val rejected = mutableSetOf<String>()
        var firstId: String? = null
        tokens.forEachIndexed { index, token ->
            val ticket = tickets.path(index)
            if (ticket.path("status").asText() == "ok") {
                firstId = firstId ?: ticket.path("id").asText(null)
            } else if (ticket.path("details").path("error").asText() == DEVICE_GONE) {
                rejected += token
            }
        }
        return PushResult(firstId != null, firstId, rejected)
    }

    private companion object {
        val HTTP_OK = 200..299
        const val DEVICE_GONE = "DeviceNotRegistered"
    }
}
