package bg.taxfiller.notification.client

import com.fasterxml.jackson.core.JacksonException
import com.fasterxml.jackson.databind.JsonNode
import com.fasterxml.jackson.databind.ObjectMapper
import org.slf4j.LoggerFactory
import java.net.URI
import java.net.URLEncoder
import java.net.http.HttpClient
import java.net.http.HttpRequest
import java.net.http.HttpResponse
import java.time.Clock
import java.time.Duration
import java.time.Instant
import java.util.Base64
import java.util.UUID
import java.util.concurrent.ExecutionException
import java.util.concurrent.TimeUnit
import java.util.concurrent.TimeoutException
import java.util.concurrent.locks.ReentrantLock
import kotlin.concurrent.withLock
import bg.taxfiller.contracts.identity.ContactPoints as IdentityContactPoints

/** Status and body of one answer. Not a data class: its text form must not show a token or an address. */
class IdentityAnswer(
    val status: Int,
    val body: String,
)

/** The HTTP calls to identity-service, behind an interface so the directory is tested without the network. */
interface IdentityTransport {
    /** Posts a form to the token endpoint with [basic] as the Basic credentials. */
    fun token(
        basic: String,
        form: String,
    ): IdentityAnswer

    fun contactPoints(
        accountId: UUID,
        bearer: String,
    ): IdentityAnswer
}

/**
 * Talks to identity-service at [baseUrl] with short limits: [connectTimeout] to connect and [timeout] for the whole
 * answer, body included. Every failure to get an answer is a [RecipientDirectoryUnavailableException] with a code and no cause.
 */
class HttpIdentityTransport(
    baseUrl: String,
    private val timeout: Duration = Duration.ofSeconds(2),
    connectTimeout: Duration = Duration.ofSeconds(1),
) : IdentityTransport {
    private val base = baseUrl.trimEnd('/')
    private val http =
        HttpClient
            .newBuilder()
            .version(HttpClient.Version.HTTP_1_1)
            .connectTimeout(connectTimeout)
            .build()

    override fun token(
        basic: String,
        form: String,
    ): IdentityAnswer =
        send(
            HttpRequest
                .newBuilder(URI.create("$base/oauth2/token"))
                .header("Authorization", "Basic $basic")
                .header("Content-Type", "application/x-www-form-urlencoded")
                .POST(HttpRequest.BodyPublishers.ofString(form)),
        )

    override fun contactPoints(
        accountId: UUID,
        bearer: String,
    ): IdentityAnswer =
        send(
            HttpRequest
                .newBuilder(URI.create("$base/v1/internal/accounts/$accountId/contact-points"))
                .header("Authorization", "Bearer $bearer")
                .GET(),
        )

    private fun send(request: HttpRequest.Builder): IdentityAnswer {
        val call = http.sendAsync(request.header("Accept", "application/json").build(), HttpResponse.BodyHandlers.ofString())
        return try {
            val response = call.get(timeout.toMillis(), TimeUnit.MILLISECONDS)
            IdentityAnswer(response.statusCode(), response.body())
        } catch (_: TimeoutException) {
            call.cancel(true)
            throw RecipientDirectoryUnavailableException("identity_timeout", silent = true)
        } catch (_: ExecutionException) {
            throw RecipientDirectoryUnavailableException("identity_unreachable", silent = true)
        } catch (_: InterruptedException) {
            call.cancel(true)
            Thread.currentThread().interrupt()
            throw RecipientDirectoryUnavailableException("interrupted")
        }
    }
}

/** This service's own OAuth client in identity-service. Not a data class: the secret must not show in a text form. */
class ServiceClient(
    val id: String,
    val secret: String,
)

/**
 * This service's machine token (client credentials, one scope), kept in memory until [MARGIN] before it expires.
 * Callers that arrive together share one request.
 */
class IdentityTokenSource(
    private val transport: IdentityTransport,
    client: ServiceClient,
    private val json: ObjectMapper,
    private val clock: Clock,
) {
    private class Cached(
        val token: String,
        val staleAt: Instant,
    )

    private val lock = ReentrantLock()
    private val basic =
        Base64.getEncoder().encodeToString("${encoded(client.id)}:${encoded(client.secret)}".toByteArray())
    private var cached: Cached? = null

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
        val answer = transport.token(basic, "grant_type=client_credentials&scope=${encoded(SCOPE)}")
        if (answer.status != HTTP_OK) throw RecipientDirectoryUnavailableException("identity_token_http_${answer.status}")
        val node = parsed(json, answer.body)
        val token = node?.path("access_token")?.textValue()
        if (token.isNullOrBlank()) throw RecipientDirectoryUnavailableException("identity_token_unreadable")
        val lifetime = Duration.ofSeconds(node.path("expires_in").asLong(0))
        return Cached(token, clock.instant().plus(lifetime).minus(MARGIN))
    }

    /** RFC 6749, 2.3.1: id and secret are form-encoded before they become Basic credentials. */
    private fun encoded(value: String): String = URLEncoder.encode(value, Charsets.UTF_8)

    private companion object {
        const val SCOPE = "contact-points:read"
        val MARGIN: Duration = Duration.ofSeconds(30)
    }
}

/**
 * [RecipientDirectory] over identity-service's `GET /v1/internal/accounts/{id}/contact-points`. Only a readable 200 says
 * anything about the account: an `email` of null is "has no address". Everything else, a refusal or a 404 included, is
 * [RecipientDirectoryUnavailableException]. A 401 gets one new token and one more try. Nothing of an answer is kept.
 * `phone` is the account's verified number (AF21), null when it has none or identity's `identity.phone_number` is off.
 *
 * After a call without any answer the next [PAUSE] fails at once: a batch of deliveries or a digest sweep then does not wait out
 * the time limit for every account (both run on the one timer thread); each is retried later as after any failure.
 */
class HttpRecipientDirectory(
    private val transport: IdentityTransport,
    private val tokens: IdentityTokenSource,
    private val json: ObjectMapper,
    private val clock: Clock,
) : RecipientDirectory {
    private val log = LoggerFactory.getLogger(HttpRecipientDirectory::class.java)

    @Volatile private var pausedUntil: Instant = Instant.MIN

    override fun lookup(accountId: UUID): ContactPoints {
        if (clock.instant() < pausedUntil) throw RecipientDirectoryUnavailableException("identity_paused")
        return try {
            ask(accountId)
        } catch (e: RecipientDirectoryUnavailableException) {
            if (e.silent) pausedUntil = clock.instant().plus(PAUSE)
            log.warn("recipient address not available, will be retried reason={}", e.reason)
            throw e
        }
    }

    private fun ask(accountId: UUID): ContactPoints {
        val token = tokens.token()
        var answer = transport.contactPoints(accountId, token)
        if (answer.status == HTTP_UNAUTHORIZED) {
            tokens.discard(token)
            answer = transport.contactPoints(accountId, tokens.token())
        }
        if (answer.status != HTTP_OK) throw RecipientDirectoryUnavailableException("identity_http_${answer.status}")
        val node = parsed(json, answer.body)
        // the contract's `email` is nullable, and the generated class reads a missing one as null: "has no address" needs it present
        if (node?.has("email") != true) throw RecipientDirectoryUnavailableException("identity_answer_unreadable")
        val points =
            try {
                json.treeToValue(node, IdentityContactPoints::class.java)
            } catch (_: JacksonException) {
                throw RecipientDirectoryUnavailableException("identity_answer_unreadable")
            }
        return ContactPoints(points.email?.takeIf(String::isNotBlank), points.phone?.takeIf(String::isNotBlank))
    }

    private companion object {
        val PAUSE: Duration = Duration.ofSeconds(5)
    }
}

private const val HTTP_OK = 200
private const val HTTP_UNAUTHORIZED = 401

/** Null when [body] is not JSON; the parser's own message quotes the body, so it goes no further. */
private fun parsed(
    json: ObjectMapper,
    body: String,
): JsonNode? =
    try {
        json.readTree(body)
    } catch (_: JacksonException) {
        null
    }
