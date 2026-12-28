package bg.taxfiller.identity

import bg.taxfiller.identity.repository.AuthorizationSessionRepository
import bg.taxfiller.identity.service.UserSessions
import com.fasterxml.jackson.databind.JsonNode
import com.nimbusds.jwt.SignedJWT
import io.kotest.matchers.collections.shouldBeEmpty
import io.kotest.matchers.collections.shouldContainExactlyInAnyOrder
import io.kotest.matchers.collections.shouldHaveSize
import io.kotest.matchers.shouldBe
import io.kotest.matchers.shouldNotBe
import io.kotest.matchers.string.shouldNotContain
import org.junit.jupiter.api.AfterAll
import org.junit.jupiter.api.Test
import org.springframework.beans.factory.annotation.Autowired
import org.springframework.boot.builder.SpringApplicationBuilder
import org.springframework.context.ConfigurableApplicationContext
import org.springframework.security.oauth2.jwt.JwtDecoder
import org.springframework.test.web.servlet.get
import java.net.URI
import java.net.URLEncoder
import java.net.http.HttpClient
import java.net.http.HttpRequest
import java.net.http.HttpResponse
import java.time.Duration
import java.time.Instant
import java.util.Base64

/**
 * D08: keys, sessions and refresh tokens live in the database, so another instance on the same database (a second
 * replica, or the same pod after a restart) sees all of them. The test context is "replica 1"; a second application
 * context on the same schema, with its own Tomcat, clock and key cache, is "replica 2".
 */
class RestartSurvivalTest : IdentityTestBase() {
    @Autowired lateinit var sessions: UserSessions

    @Autowired lateinit var jwtDecoder: JwtDecoder

    @Autowired lateinit var sessionRepository: AuthorizationSessionRepository

    companion object {
        private val second: ConfigurableApplicationContext by lazy {
            SpringApplicationBuilder(IdentityApplication::class.java, TestBeans::class.java)
                // command line arguments: default properties would lose against application.yml
                .run(
                    "--server.port=0",
                    "--spring.datasource.url=${TestDatabase.url}",
                    "--spring.flyway.default-schema=${TestDatabase.schema}",
                )
        }

        @JvmStatic
        @AfterAll
        fun stopSecond() {
            if (secondStarted) second.close()
        }

        private var secondStarted = false
    }

    private fun replica2(): ConfigurableApplicationContext = second.also { secondStarted = true }

    private fun port() = replica2().environment.getProperty("local.server.port")

    /** The grant request of a client at replica 2's token endpoint, over real HTTP. */
    private fun refreshAtReplica2(refreshToken: String): Pair<Int, JsonNode> {
        val credentials = Base64.getEncoder().encodeToString("${props.clients.bff.id}:${props.clients.bff.secret}".toByteArray())
        val form = "grant_type=refresh_token&refresh_token=" + URLEncoder.encode(refreshToken, Charsets.UTF_8)
        val request =
            HttpRequest
                .newBuilder(URI("http://localhost:${port()}/oauth2/token"))
                .header("Authorization", "Basic $credentials")
                .header("Content-Type", "application/x-www-form-urlencoded")
                .POST(HttpRequest.BodyPublishers.ofString(form))
                .build()
        val response = HttpClient.newHttpClient().send(request, HttpResponse.BodyHandlers.ofString())
        return response.statusCode() to json.readTree(response.body())
    }

    private fun retiredTokensOf(userId: java.util.UUID) =
        jdbc
            .sql(
                "select count(*) from retired_refresh_token r join oauth2_authorization a on a.id = r.authorization_id where a.principal_name = ?",
            ).param(userId.toString())

    private fun jwksKids(): List<String> =
        json
            .readTree(
                mvc
                    .get("/oauth2/jwks")
                    .andReturn()
                    .response.contentAsString,
            )["keys"]
            .map { it["kid"].asText() }

    @Test
    fun `two instances on one database serve the same keys, and a token of one verifies on the other`() {
        val (_, email) = createUser()
        val tokens = bffTokens(email)
        val access = tokens["access_token"].asText()

        val jwks2 =
            HttpClient
                .newHttpClient()
                .send(HttpRequest.newBuilder(URI("http://localhost:${port()}/oauth2/jwks")).build(), HttpResponse.BodyHandlers.ofString())
        val kids2 = json.readTree(jwks2.body())["keys"].map { it["kid"].asText() }
        kids2 shouldContainExactlyInAnyOrder jwksKids()
        jwks2.body() shouldNotContain "\"d\"" // no private exponent in the key set

        val kid = SignedJWT.parse(access).header.keyID
        kid shouldBe jdbc.sql("select kid from signing_key where state = 'active'").query(String::class.java).single()
        kids2 shouldContainExactlyInAnyOrder listOf(kid)

        replica2().getBean(JwtDecoder::class.java).decode(access).subject shouldBe userId(email).toString()

        // and the other way round: a token signed by instance 2 verifies on instance 1
        val (_, refreshed) = refreshAtReplica2(tokens["refresh_token"].asText())
        jwtDecoder.decode(refreshed["access_token"].asText()).subject shouldBe userId(email).toString()
    }

    @Test
    fun `a refresh token issued before a restart still works after it, and sessions are shared`() {
        val (id, email) = createUser()
        val first = bffTokens(email)["refresh_token"].asText()

        val (status, body) = refreshAtReplica2(first)
        status shouldBe 200
        val second = body["refresh_token"].asText()
        second shouldNotBe first
        sessions.list(id) shouldHaveSize 1 // the session the other instance rotated is this one

        refresh(second).andExpect { status { isOk() } } // and back
    }

    @Test
    fun `reuse detection works across instances, grace window included`() {
        val (id, email) = createUser()
        val first = bffTokens(email)["refresh_token"].asText()
        val second =
            refresh(first)
                .andReturn()
                .response.contentAsString
                .let { json.readTree(it)["refresh_token"].asText() }
        val clock2 = replica2().getBean(MutableClock::class.java)

        clock2.set(clock.instant().plusSeconds(1)) // moments after the rotation: a refresh race, refused but harmless
        refreshAtReplica2(first).first shouldBe 400
        sessions.list(id) shouldHaveSize 1

        clock2.set(clock.instant().plus(Duration.ofSeconds(props.refreshReuseGrace.seconds + 1)))
        val (status, body) = refreshAtReplica2(first)
        status shouldBe 400
        body["error"].asText() shouldBe "invalid_grant"
        sessions.list(id).shouldBeEmpty() // the session ended for everyone
        refresh(second).andExpect { status { isBadRequest() } }
    }

    @Test
    fun `the stored authorization carries no password hash and the purge keeps live sessions and drops expired ones`() {
        // what other tests left behind may have expired meanwhile on a slow machine
        sessionRepository.purgeExpired(Instant.now()) // test-quality: allow-clock as below
        val (id, email) = createUser()
        val first = bffTokens(email)["refresh_token"].asText()
        refresh(first).andExpect { status { isOk() } } // leaves a rotated token behind

        val stored =
            jdbc
                .sql(
                    "select attributes from oauth2_authorization where principal_name = ?",
                ).param(id.toString())
                .query(String::class.java)
                .single()
        stored shouldNotContain "argon2"

        // test-quality: allow-clock the purge compares with timestamps written by the database's now()
        sessionRepository.purgeExpired(Instant.now()).authorizations shouldBe 0
        sessions.list(id) shouldHaveSize 1
        retiredTokensOf(id).query(Int::class.java).single() shouldBe 1

        // test-quality: allow-clock the purge compares with timestamps written by the database's now()
        val purged = sessionRepository.purgeExpired(Instant.now().plus(Duration.ofDays(2)))
        (purged.authorizations >= 1) shouldBe true
        sessions.list(id).shouldBeEmpty()
        retiredTokensOf(id).query(Int::class.java).single() shouldBe 0
        jdbc
            .sql(
                "select count(*) from authorization_session s where not exists (select 1 from oauth2_authorization a where a.id = s.authorization_id)",
            ).query(Int::class.java)
            .single() shouldBe 0
    }
}
