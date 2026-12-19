package bg.taxfiller.admin.client

import bg.taxfiller.admin.model.AnalyticsTotals
import bg.taxfiller.admin.model.AnalyticsUnavailableException
import bg.taxfiller.admin.model.ProductAnalyticsSource
import bg.taxfiller.admin.model.RouteViews
import com.fasterxml.jackson.databind.JsonNode
import com.fasterxml.jackson.databind.ObjectMapper
import java.io.IOException
import java.net.URI
import java.net.http.HttpClient
import java.net.http.HttpRequest
import java.net.http.HttpResponse
import java.time.Duration
import java.time.Instant
import java.util.UUID

/** Where the self-hosted Umami is and how admin-service signs in to it (a view-only account; OP03). */
data class UmamiSettings(
    /** In-cluster address, for example `http://umami.umami.svc`; empty means not configured. */
    val url: String,
    /** The website (a UUID) whose aggregates are read; empty means not configured. */
    val websiteId: String,
    val username: String,
    val password: String,
    val timeout: Duration,
)

/**
 * [ProductAnalyticsSource] over Umami's HTTP API. Everything this service assumes about Umami lives in this one class;
 * the shapes below follow the Umami 2.x API documentation and are **[verify] at the first install** (deploy/platform/umami/README.md):
 * - `POST /api/auth/login` with `{username, password}` answers `{token, ...}`; the token is sent as `Authorization: Bearer`.
 * - `GET /api/websites/{id}/stats?startAt=&endAt=` (epoch milliseconds) answers `{pageviews: {value}, visitors: {value}, ...}`;
 *   a bare number per field (as newer releases may send) is read too.
 * - `GET /api/websites/{id}/metrics?startAt=&endAt=&type=url` answers `[{x: path, y: views}]` (the type may be `path` in 3.x).
 * Response bodies are never logged or put into an exception: only a fixed reason or the status code.
 */
class UmamiAnalyticsClient(
    private val settings: UmamiSettings,
    private val http: HttpClient,
    private val json: ObjectMapper,
) : ProductAnalyticsSource {
    private val base: String = settings.url.trimEnd('/')
    private val website: UUID? = runCatching { UUID.fromString(settings.websiteId.trim()) }.getOrNull()

    @Volatile private var token: String? = null

    override val configured: Boolean =
        website != null && (base.startsWith("http://") || base.startsWith("https://"))

    override fun totals(
        from: Instant,
        to: Instant,
    ): AnalyticsTotals {
        val body = get("/api/websites/$website/stats?${window(from, to)}")
        return AnalyticsTotals(count(body, "pageviews"), count(body, "visitors"))
    }

    override fun pathViews(
        from: Instant,
        to: Instant,
    ): List<RouteViews> {
        val body = get("/api/websites/$website/metrics?${window(from, to)}&type=$PATH_METRIC")
        if (!body.isArray) throw AnalyticsUnavailableException("unexpected metrics shape")
        return body.map { RouteViews(it.path("x").asText(""), it.path("y").asLong(0)) }
    }

    private fun window(
        from: Instant,
        to: Instant,
    ) = "startAt=${from.toEpochMilli()}&endAt=${to.toEpochMilli()}"

    /** A number field, either bare or as `{value}`; anything else means the API is not what this class expects. */
    private fun count(
        body: JsonNode,
        field: String,
    ): Long {
        val node = body.path(field)
        val value = if (node.isObject) node.path("value") else node
        if (!value.isNumber) throw AnalyticsUnavailableException("unexpected stats shape")
        return value.asLong()
    }

    /** GET with the cached token; one new sign-in when Umami says the token is no longer valid. */
    private fun get(path: String): JsonNode {
        if (!configured) throw AnalyticsUnavailableException("not configured")
        val first = send(read(path, signIn(false)))
        if (first.statusCode() != UNAUTHORIZED) return parse(first)
        return parse(send(read(path, signIn(true))))
    }

    private fun read(
        path: String,
        bearer: String,
    ): HttpRequest =
        HttpRequest
            .newBuilder(URI.create(base + path))
            .timeout(settings.timeout)
            .header("Accept", "application/json")
            .header("Authorization", "Bearer $bearer")
            .GET()
            .build()

    private fun signIn(renew: Boolean): String {
        if (!renew) token?.let { return it }
        val body = json.writeValueAsString(mapOf("username" to settings.username, "password" to settings.password))
        val request =
            HttpRequest
                .newBuilder(URI.create("$base/api/auth/login"))
                .timeout(settings.timeout)
                .header("Content-Type", "application/json")
                .POST(HttpRequest.BodyPublishers.ofString(body))
                .build()
        val fresh = parse(send(request)).path("token").asText("")
        if (fresh.isBlank()) throw AnalyticsUnavailableException("sign-in gave no token")
        token = fresh
        return fresh
    }

    private fun send(request: HttpRequest): HttpResponse<String> =
        try {
            http.send(request, HttpResponse.BodyHandlers.ofString())
        } catch (e: IOException) {
            throw AnalyticsUnavailableException("not reachable (${e.javaClass.simpleName})", e)
        } catch (e: InterruptedException) {
            Thread.currentThread().interrupt()
            throw AnalyticsUnavailableException("interrupted", e)
        }

    private fun parse(response: HttpResponse<String>): JsonNode {
        if (response.statusCode() !in OK_RANGE) throw AnalyticsUnavailableException("status ${response.statusCode()}")
        return try {
            json.readTree(response.body())
        } catch (e: IOException) {
            throw AnalyticsUnavailableException("not JSON", e)
        }
    }

    companion object {
        /** Umami's metric type for page paths: `url` in 2.x [verify]; `path` in later releases. */
        const val PATH_METRIC = "url"
        private const val UNAUTHORIZED = 401
        private val OK_RANGE = 200..299
    }
}
