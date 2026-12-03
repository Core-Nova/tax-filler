package bg.taxfiller.flags.client

import bg.taxfiller.flags.model.FlagSnapshot
import java.io.IOException
import java.net.URI
import java.net.http.HttpClient
import java.net.http.HttpRequest
import java.net.http.HttpResponse
import java.time.Duration

/** Where a reader gets the current snapshot from; throws when it cannot. */
fun interface SnapshotSource {
    fun fetch(): FlagSnapshot
}

/**
 * Fetches `GET /v1/flags/snapshot` from admin-service with a service bearer token that carries the scope
 * `flags:read`. The token comes from a supplier so it can be renewed.
 */
class HttpSnapshotSource(
    private val baseUrl: URI,
    private val token: () -> String,
    private val parser: SnapshotParser = SnapshotParser(),
    private val http: HttpClient = HttpClient.newBuilder().connectTimeout(TIMEOUT).build(),
) : SnapshotSource {
    override fun fetch(): FlagSnapshot {
        val request =
            HttpRequest
                .newBuilder(baseUrl.resolve("/v1/flags/snapshot"))
                .timeout(TIMEOUT)
                .header("Authorization", "Bearer ${token()}")
                .header("Accept", "application/json")
                .GET()
                .build()
        val response = http.send(request, HttpResponse.BodyHandlers.ofString())
        if (response.statusCode() != HTTP_OK) throw IOException("snapshot request answered ${response.statusCode()}")
        return parser.parse(response.body())
    }

    private companion object {
        const val HTTP_OK = 200
        val TIMEOUT: Duration = Duration.ofSeconds(3)
    }
}
