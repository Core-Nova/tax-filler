package bg.taxfiller.filing

import bg.taxfiller.contracts.taxengine.TaxEngineRestClient
import bg.taxfiller.filing.client.IdentityServiceTokens
import bg.taxfiller.filing.client.NoServiceToken
import bg.taxfiller.filing.client.TaxEngineDeadlineSource
import bg.taxfiller.filing.model.DeadlineUnavailableException
import bg.taxfiller.filing.model.ServiceTokenSource
import bg.taxfiller.security.service.ClientCredentialsTokens
import bg.taxfiller.security.service.HttpTokenEndpoint
import bg.taxfiller.security.service.ServiceClientCredentials
import com.sun.net.httpserver.HttpServer
import io.kotest.assertions.throwables.shouldThrow
import io.kotest.matchers.shouldBe
import org.junit.jupiter.api.AfterEach
import org.junit.jupiter.api.BeforeEach
import org.junit.jupiter.api.Test
import org.springframework.web.client.RestClient
import java.net.InetSocketAddress
import java.time.Duration
import java.time.Instant
import java.time.LocalDate

/** O07: the deadline read from tax-engine's rule pack over HTTP, with a client credentials token. */
class TaxEngineDeadlineSourceTest {
    private lateinit var server: HttpServer
    private val seenAuth = mutableListOf<String?>()
    private var tokenCalls = 0
    private val tokenForms = mutableListOf<String>()
    private var pack =
        engineDeadlines(
            deadline("vat_return_monthly", "2026-01", "2026-02-14") + "," +
                deadline("annual_personal_return", "2026", "2027-04-30"),
        )

    @BeforeEach
    fun start() {
        server = HttpServer.create(InetSocketAddress("127.0.0.1", 0), 0)
        server.createContext("/token") {
            tokenCalls++
            tokenForms.add(it.requestBody.readAllBytes().decodeToString())
            val body = """{"access_token":"t$tokenCalls","expires_in":300}""".toByteArray()
            it.responseHeaders.add("Content-Type", "application/json")
            it.sendResponseHeaders(200, body.size.toLong())
            it.responseBody.use { out -> out.write(body) }
        }
        server.createContext("/v1/BG/2026/deadlines") {
            seenAuth.add(it.requestHeaders.getFirst("Authorization"))
            val body = pack.toByteArray()
            it.responseHeaders.add("Content-Type", "application/json")
            it.sendResponseHeaders(200, body.size.toLong())
            it.responseBody.use { out -> out.write(body) }
        }
        server.start()
    }

    @AfterEach
    fun stop() = server.stop(0)

    private fun client() = TaxEngineRestClient(RestClient.builder().baseUrl("http://127.0.0.1:${server.address.port}").build())

    private val clock =
        object : java.time.Clock() {
            var now: Instant = Instant.parse("2027-01-01T00:00:00Z")

            override fun getZone() = java.time.ZoneOffset.UTC

            override fun withZone(zone: java.time.ZoneId?): java.time.Clock = this

            override fun instant(): Instant = now
        }

    @Test
    fun `the annual return date is read from the rule pack with the service token, which is reused until it is stale`() {
        val tokens =
            IdentityServiceTokens(
                ClientCredentialsTokens(
                    HttpTokenEndpoint("http://127.0.0.1:${server.address.port}/token"),
                    ServiceClientCredentials("c", "s"),
                    "deadlines:read",
                    clock,
                ),
            )
        val source = TaxEngineDeadlineSource(client(), tokens, "annual_personal_return", "BG")
        source.filingDeadline(2026) shouldBe LocalDate.parse("2027-04-30")
        source.filingDeadline(2026) shouldBe LocalDate.parse("2027-04-30")
        tokenCalls shouldBe 1
        // P06: the scope names tax-engine, so identity puts only tax-engine in the token's audience
        tokenForms.single() shouldBe "grant_type=client_credentials&scope=deadlines%3Aread"
        seenAuth shouldBe listOf("Bearer t1", "Bearer t1")
        clock.now = clock.now.plus(Duration.ofSeconds(280))
        source.filingDeadline(2026)
        tokenCalls shouldBe 2
    }

    @Test
    fun `a year without a pack has no deadline, an unknown rule has none, a missing client is unavailable`() {
        val tokens =
            IdentityServiceTokens(
                ClientCredentialsTokens(
                    HttpTokenEndpoint("http://127.0.0.1:${server.address.port}/token"),
                    ServiceClientCredentials("c", "s"),
                    "deadlines:read",
                    clock,
                ),
            )
        TaxEngineDeadlineSource(client(), tokens, "annual_personal_return", "BG").filingDeadline(2031) shouldBe null
        TaxEngineDeadlineSource(client(), tokens, "no_such_rule", "BG").filingDeadline(2026) shouldBe null
        shouldThrow<DeadlineUnavailableException> {
            TaxEngineDeadlineSource(client(), NoServiceToken(), "annual_personal_return", "BG").filingDeadline(2026)
        }.code shouldBe "no_service_client"
    }

    @Test
    fun `an answer not of the contract's shape is unavailable, not a missing deadline`() {
        val tokens =
            object : ServiceTokenSource {
                override fun token() = "t"
            }
        pack = """{"deadlines":[{"ruleKey":"annual_personal_return","period":"2026","due":"2027-04-30"}]}"""
        shouldThrow<DeadlineUnavailableException> {
            TaxEngineDeadlineSource(client(), tokens, "annual_personal_return", "BG").filingDeadline(2026)
        }.code shouldBe "engine_unreadable"
        pack = engineDeadlines(deadline("annual_personal_return", "2026", "soon"))
        shouldThrow<DeadlineUnavailableException> {
            TaxEngineDeadlineSource(client(), tokens, "annual_personal_return", "BG").filingDeadline(2026)
        }.code shouldBe "engine_unreadable"
    }
}

/** A rule pack deadline as tax-engine's contract shapes it (`Deadline`, contracts/openapi/tax-engine.yaml). */
fun deadline(
    ruleKey: String,
    period: String,
    due: String,
): String =
    """{"ruleKey":"$ruleKey","title":{"bg":"Срок","en":"Deadline"},"serviceKeys":[],"entityKinds":["person"],
        "period":"$period","due":"$due","legalRef":"чл. 53 ЗДДФЛ","penalty":null,"verify":true}"""

/** tax-engine's `Deadlines` answer with [deadlines] (JSON objects, comma separated) and, when given, [corrections]. */
fun engineDeadlines(
    deadlines: String,
    corrections: String? = null,
): String =
    """{"taxYear":2026,"currency":"EUR","packVersion":"2026.1","packChecksum":"c","nonWorkingDaysApplied":false,
        "deadlines":[$deadlines],"obligations":[],"penalties":[]${corrections?.let { ",\"corrections\":[$it]" } ?: ""}}"""
