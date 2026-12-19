package bg.taxfiller.security.service

import com.nimbusds.jose.util.JSONObjectUtils
import java.net.URI
import java.net.URLEncoder
import java.net.http.HttpClient
import java.net.http.HttpRequest
import java.net.http.HttpResponse
import java.text.ParseException
import java.time.Clock
import java.time.Duration
import java.time.Instant
import java.util.Base64
import java.util.concurrent.locks.ReentrantLock
import kotlin.concurrent.withLock

/** No service token could be had; [reason] is a short code without the token, the secret or the answer body. */
class ServiceTokenUnavailableException(
    val reason: String,
) : RuntimeException("service token unavailable: $reason")

/** Status and body of one answer of the token endpoint. Not a data class: its text form must not show a token. */
class TokenAnswer(
    val status: Int,
    val body: String,
)

/** Posts a form to identity-service's token endpoint; behind an interface so the cache is tested without the network. */
fun interface TokenEndpoint {
    fun post(
        basicCredentials: String,
        form: String,
    ): TokenAnswer
}

/** [TokenEndpoint] over `java.net.http` with short limits; any failure to get an answer is [ServiceTokenUnavailableException]. */
class HttpTokenEndpoint(
    tokenUrl: String,
    private val timeout: Duration = Duration.ofSeconds(3),
    connectTimeout: Duration = Duration.ofSeconds(2),
) : TokenEndpoint {
    private val uri = URI.create(tokenUrl)
    private val http =
        HttpClient
            .newBuilder()
            .version(HttpClient.Version.HTTP_1_1)
            .connectTimeout(connectTimeout)
            .build()

    // the IOException is deliberately not kept as a cause: its message can carry the endpoint address, and the
    // reason names only its class
    @Suppress("SwallowedException")
    override fun post(
        basicCredentials: String,
        form: String,
    ): TokenAnswer {
        val request =
            HttpRequest
                .newBuilder(uri)
                .timeout(timeout)
                .header("Authorization", "Basic $basicCredentials")
                .header("Content-Type", "application/x-www-form-urlencoded")
                .header("Accept", "application/json")
                .POST(HttpRequest.BodyPublishers.ofString(form))
                .build()
        return try {
            val response = http.send(request, HttpResponse.BodyHandlers.ofString())
            TokenAnswer(response.statusCode(), response.body())
        } catch (e: java.io.IOException) {
            throw ServiceTokenUnavailableException("token_${e.javaClass.simpleName}")
        } catch (_: InterruptedException) {
            Thread.currentThread().interrupt()
            throw ServiceTokenUnavailableException("interrupted")
        }
    }
}

/** A service's own OAuth client in identity-service. Not a data class: the secret must not show in a text form. */
class ServiceClientCredentials(
    val clientId: String,
    val clientSecret: String,
) {
    override fun toString(): String = "ServiceClientCredentials($clientId)"
}

/**
 * A service's machine token (OAuth client credentials, P06) for one target: [scope] names what it may do, and
 * identity-service sets `aud` to the one service that scope is for (`Scopes.SERVICE_AUDIENCES`), so the token is useless
 * against any other service. Kept in memory until [margin] before it expires; callers that arrive together share one
 * request; [discard] forgets a token the target refused (401), so the next call fetches a new one.
 */
class ClientCredentialsTokens(
    private val endpoint: TokenEndpoint,
    client: ServiceClientCredentials,
    private val scope: String,
    private val clock: Clock = Clock.systemUTC(),
    private val margin: Duration = Duration.ofSeconds(30),
) {
    private class Cached(
        val token: String,
        val staleAt: Instant,
    )

    private val lock = ReentrantLock()
    private val basic =
        Base64.getEncoder().encodeToString("${encoded(client.clientId)}:${encoded(client.clientSecret)}".toByteArray())
    private var cached: Cached? = null

    init {
        require(scope.isNotBlank()) { "a service token names one scope" }
        require(client.clientSecret.isNotBlank()) { "${client.clientId}: client secret missing" }
    }

    /** The current token, fetched when there is none or it is about to expire. */
    fun token(): String =
        lock.withLock {
            val current = cached?.takeIf { clock.instant() < it.staleAt } ?: fetch().also { cached = it }
            current.token
        }

    /** Forgets [refused], unless another caller has already replaced it. */
    fun discard(refused: String) =
        lock.withLock {
            if (cached?.token == refused) cached = null
        }

    private fun fetch(): Cached {
        val answer = endpoint.post(basic, "grant_type=client_credentials&scope=${encoded(scope)}")
        if (answer.status != HTTP_OK) throw ServiceTokenUnavailableException("token_http_${answer.status}")
        val body =
            try {
                JSONObjectUtils.parse(answer.body)
            } catch (_: ParseException) {
                throw ServiceTokenUnavailableException("token_unreadable")
            }
        val token = body["access_token"] as? String
        if (token.isNullOrBlank()) throw ServiceTokenUnavailableException("token_unreadable")
        val lifetime = Duration.ofSeconds((body["expires_in"] as? Number)?.toLong() ?: 0)
        return Cached(token, clock.instant().plus(lifetime).minus(margin))
    }

    private companion object {
        const val HTTP_OK = 200

        /** RFC 6749, 2.3.1: id and secret are form-encoded before they become Basic credentials. */
        fun encoded(value: String): String = URLEncoder.encode(value, Charsets.UTF_8)
    }
}
