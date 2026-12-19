package bg.taxfiller.web.errors

import java.io.IOException
import java.net.URI
import java.net.URISyntaxException
import java.net.http.HttpClient
import java.net.http.HttpRequest
import java.net.http.HttpResponse
import java.time.Duration

/** The parts of a DSN (`http(s)://<publicKey>@<host>[:port][/<path>]/<projectId>`) the store call needs. */
data class Dsn(
    /** `https://host:port/path` without the project id. */
    val base: String,
    val publicKey: String,
    val projectId: String,
) {
    /** The store endpoint. */
    val storeUrl: String get() = "$base/api/$projectId/store/"

    companion object {
        private val PROJECT = Regex("^[0-9]+$")

        /** The DSN's parts, or null when it is empty or malformed (the caller then reports nothing). */
        fun parse(dsn: String?): Dsn? {
            val text = dsn?.trim().orEmpty()
            if (text.isEmpty()) return null
            val uri =
                try {
                    URI(text)
                } catch (_: URISyntaxException) {
                    return null
                }
            val key = uri.rawUserInfo?.substringBefore(':').orEmpty()
            val segments =
                uri.rawPath
                    .orEmpty()
                    .split('/')
                    .filter { it.isNotEmpty() }
            val project = segments.lastOrNull().orEmpty()
            val scheme = uri.scheme?.lowercase()
            val complete = key.isNotEmpty() && uri.host != null && PROJECT.matches(project)
            if (scheme !in setOf("http", "https") || !complete) return null
            val port = if (uri.port >= 0) ":${uri.port}" else ""
            val prefix = segments.dropLast(1).joinToString("") { "/$it" }
            return Dsn("$scheme://${uri.host}$port$prefix", key, project)
        }
    }
}

/**
 * OP01c: a minimal sender of Sentry `store` events on `java.net.http`, instead of the Sentry Java SDK (ADR 0005, decision
 * update OP01c). It POSTs the body it is given with two headers of its own (`content-type`, `x-sentry-auth`) and a fixed
 * user agent; it follows no redirect; a timeout, a network error or a non-2xx answer drops the event (false).
 */
class HttpStoreSender(
    private val dsn: Dsn,
    private val timeout: Duration,
    private val client: HttpClient =
        HttpClient
            .newBuilder()
            // HTTP/1.1: no h2c upgrade headers on a plain-http DSN
            .version(HttpClient.Version.HTTP_1_1)
            .connectTimeout(timeout)
            .followRedirects(HttpClient.Redirect.NEVER)
            .build(),
) : ErrorEventSender {
    override fun send(body: String): Boolean {
        val request =
            HttpRequest
                .newBuilder(URI.create(dsn.storeUrl))
                .timeout(timeout)
                .header("Content-Type", "application/json")
                .header("User-Agent", USER_AGENT)
                .header(
                    "X-Sentry-Auth",
                    "Sentry sentry_version=7, sentry_client=$USER_AGENT, sentry_key=${dsn.publicKey}",
                ).POST(HttpRequest.BodyPublishers.ofString(body))
                .build()
        return try {
            client.send(request, HttpResponse.BodyHandlers.discarding()).statusCode() in OK
        } catch (_: IOException) {
            false
        } catch (_: InterruptedException) {
            Thread.currentThread().interrupt()
            false
        }
    }

    private companion object {
        const val USER_AGENT = "${ErrorEventFactory.SDK_NAME}/${ErrorEventFactory.SDK_VERSION}"
        val OK = 200..299
    }
}
