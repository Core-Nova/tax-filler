package bg.taxfiller.identity

import com.fasterxml.jackson.databind.ObjectMapper
import com.nimbusds.jose.JWSAlgorithm
import com.nimbusds.jose.JWSHeader
import com.nimbusds.jose.crypto.RSASSASigner
import com.nimbusds.jose.jwk.JWKSet
import com.nimbusds.jose.jwk.RSAKey
import com.nimbusds.jose.jwk.gen.RSAKeyGenerator
import com.nimbusds.jwt.JWTClaimsSet
import com.nimbusds.jwt.SignedJWT
import com.sun.net.httpserver.HttpExchange
import com.sun.net.httpserver.HttpServer
import org.springframework.web.util.UriComponentsBuilder
import java.net.InetSocketAddress
import java.net.URLDecoder
import java.nio.charset.StandardCharsets
import java.security.MessageDigest
import java.time.Duration
import java.time.Instant
import java.util.Base64
import java.util.Date
import java.util.UUID
import java.util.concurrent.ConcurrentHashMap

/** A Google account as the fake provider signs it in, and how the test wants the ID token bent (for the refusal tests). */
data class FakeGoogleUser(
    val subject: String = "g-" + UUID.randomUUID().toString(),
    val email: String,
    val emailVerified: Boolean = true,
    val nonceOverride: String? = null,
    val audienceOverride: String? = null,
    val issuerOverride: String? = null,
    val lifetime: Duration = Duration.ofMinutes(5),
    val signWithOtherKey: Boolean = false,
)

/**
 * An in-process OpenID provider for the Google tests (GS13): discovery, JWKS and token endpoints over real HTTP on a free
 * port, ID tokens signed with a test RSA key. The authorize step is a method ([approve], [deny]) the test calls with the
 * address identity-service redirected to, standing in for the person at Google. Never real Google.
 */
object FakeOidcProvider {
    const val CLIENT_ID = "test-google-client"
    const val CLIENT_SECRET = "test-google-secret"

    private val json = ObjectMapper()
    private val key: RSAKey = RSAKeyGenerator(2048).keyID("fake-1").generate()
    private val otherKey: RSAKey = RSAKeyGenerator(2048).keyID("fake-1").generate()
    private val codes = ConcurrentHashMap<String, Grant>()

    /** When true the token endpoint answers 503 (provider unavailable). */
    @Volatile var tokenEndpointDown = false

    /** How many token requests arrived (a refused callback must not reach the token endpoint). */
    @Volatile var tokenRequests = 0

    private data class Grant(
        val user: FakeGoogleUser,
        val nonce: String?,
        val challenge: String?,
        val clientId: String,
        val redirectUri: String,
    )

    private val server: HttpServer =
        HttpServer.create(InetSocketAddress("127.0.0.1", 0), 0).apply {
            createContext("/.well-known/openid-configuration") { send(it, 200, discovery()) }
            createContext("/jwks") { send(it, 200, JWKSet(key.toPublicJWK()).toString()) }
            createContext("/token") { token(it) }
            start()
        }

    val issuer: String = "http://127.0.0.1:${server.address.port}"

    /** The person approves at the provider: returns the callback path and query identity-service gets the browser back on. */
    fun approve(
        authorizeUrl: String,
        user: FakeGoogleUser,
    ): String {
        val params = UriComponentsBuilder.fromUriString(authorizeUrl).build().queryParams
        val code = UUID.randomUUID().toString()
        val redirect = decode(params.getFirst("redirect_uri")!!)
        codes[code] =
            Grant(
                user,
                params.getFirst("nonce")?.let(::decode),
                params.getFirst("code_challenge")?.let(::decode),
                decode(params.getFirst("client_id")!!),
                redirect,
            )
        return callback(redirect, "code=$code&state=${params.getFirst("state")}")
    }

    /** The person cancels at the provider's consent screen. */
    fun deny(authorizeUrl: String): String {
        val params = UriComponentsBuilder.fromUriString(authorizeUrl).build().queryParams
        return callback(decode(params.getFirst("redirect_uri")!!), "error=access_denied&state=${params.getFirst("state")}")
    }

    private fun callback(
        redirect: String,
        query: String,
    ): String = UriComponentsBuilder.fromUriString(redirect).build().path + "?" + query

    private fun discovery(): String =
        json.writeValueAsString(
            mapOf(
                "issuer" to issuer,
                "authorization_endpoint" to "$issuer/authorize",
                "token_endpoint" to "$issuer/token",
                "jwks_uri" to "$issuer/jwks",
                "response_types_supported" to listOf("code"),
                "subject_types_supported" to listOf("public"),
                "id_token_signing_alg_values_supported" to listOf("RS256"),
                "code_challenge_methods_supported" to listOf("S256"),
            ),
        )

    private fun token(exchange: HttpExchange) {
        tokenRequests++
        if (tokenEndpointDown) return send(exchange, 503, """{"error":"temporarily_unavailable"}""")
        val form = parseForm(String(exchange.requestBody.readAllBytes(), StandardCharsets.UTF_8))
        val grant = codes.remove(form["code"].orEmpty())
        val basic = exchange.requestHeaders.getFirst("Authorization").orEmpty()
        val expectedBasic = "Basic " + Base64.getEncoder().encodeToString("$CLIENT_ID:$CLIENT_SECRET".toByteArray())
        val problem =
            when {
                grant == null -> "invalid_grant"
                basic != expectedBasic -> "invalid_client"
                form["redirect_uri"] != grant.redirectUri -> "invalid_grant"
                grant.challenge == null || grant.challenge != s256(form["code_verifier"].orEmpty()) -> "invalid_grant"
                else -> null
            }
        if (problem != null || grant == null) return send(exchange, 400, """{"error":"$problem"}""")
        val body =
            mapOf(
                "access_token" to "fake-access-" + UUID.randomUUID(),
                "token_type" to "Bearer",
                "expires_in" to 3600,
                "scope" to "openid email",
                "id_token" to idToken(grant),
            )
        send(exchange, 200, json.writeValueAsString(body))
    }

    private fun idToken(grant: Grant): String {
        val user = grant.user
        val now = Instant.now() // test-quality: allow-clock the id token is validated against the real time by the client registration
        val claims =
            JWTClaimsSet
                .Builder()
                .issuer(user.issuerOverride ?: issuer)
                .subject(user.subject)
                .audience(user.audienceOverride ?: grant.clientId)
                .claim("azp", user.audienceOverride ?: grant.clientId)
                .issueTime(Date.from(now.minusSeconds(1)))
                .expirationTime(Date.from(now.plus(user.lifetime)))
                .claim("email", user.email)
                .claim("email_verified", user.emailVerified)
                .claim("name", "Test Person")
                .apply { (user.nonceOverride ?: grant.nonce)?.let { claim("nonce", it) } }
                .build()
        val jwt = SignedJWT(JWSHeader.Builder(JWSAlgorithm.RS256).keyID(key.keyID).build(), claims)
        jwt.sign(RSASSASigner(if (user.signWithOtherKey) otherKey else key))
        return jwt.serialize()
    }

    private fun s256(verifier: String): String =
        Base64.getUrlEncoder().withoutPadding().encodeToString(MessageDigest.getInstance("SHA-256").digest(verifier.toByteArray()))

    private fun parseForm(body: String): Map<String, String> =
        body
            .split('&')
            .filter { it.contains('=') }
            .associate { decode(it.substringBefore('=')) to decode(it.substringAfter('=')) }

    private fun decode(value: String): String = URLDecoder.decode(value, StandardCharsets.UTF_8)

    private fun send(
        exchange: HttpExchange,
        status: Int,
        body: String,
    ) {
        val bytes = body.toByteArray()
        exchange.responseHeaders.add("Content-Type", "application/json")
        exchange.sendResponseHeaders(status, bytes.size.toLong())
        exchange.responseBody.use { it.write(bytes) }
    }
}
