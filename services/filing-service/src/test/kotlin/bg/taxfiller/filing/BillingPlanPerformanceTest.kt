package bg.taxfiller.filing

import bg.taxfiller.contracts.billing.BillingRestClient
import bg.taxfiller.filing.client.BillingPlanPerformance
import bg.taxfiller.filing.config.PlanPerformanceConfig
import bg.taxfiller.filing.config.PlanPerformanceProperties
import bg.taxfiller.filing.model.PlanPerformanceUnavailableException
import bg.taxfiller.filing.model.PreparedReturn
import bg.taxfiller.security.service.ClientCredentialsTokens
import bg.taxfiller.security.service.HttpTokenEndpoint
import bg.taxfiller.security.service.ServiceClientCredentials
import com.sun.net.httpserver.HttpServer
import io.kotest.assertions.throwables.shouldThrow
import io.kotest.matchers.shouldBe
import io.kotest.matchers.string.shouldContain
import org.junit.jupiter.api.AfterEach
import org.junit.jupiter.api.BeforeEach
import org.junit.jupiter.api.Test
import org.springframework.web.client.RestClient
import java.net.InetSocketAddress
import java.time.Clock
import java.time.Instant
import java.time.ZoneOffset
import java.util.UUID

/** V37, V40: marking a person's paid plans performed in billing-service with filing-service's own client token. Random ids only. */
class BillingPlanPerformanceTest {
    private lateinit var server: HttpServer
    private val seenAuth = mutableListOf<String?>()
    private val seenPaths = mutableListOf<String>()
    private val tokenForms = mutableListOf<String>()
    private val seenBodies = mutableListOf<String>()
    private var status = 200

    @BeforeEach
    fun start() {
        server = HttpServer.create(InetSocketAddress("127.0.0.1", 0), 0)
        server.createContext("/token") {
            tokenForms.add(it.requestBody.readAllBytes().decodeToString())
            val body = """{"access_token":"t1","expires_in":300}""".toByteArray()
            it.responseHeaders.add("Content-Type", "application/json")
            it.sendResponseHeaders(200, body.size.toLong())
            it.responseBody.use { out -> out.write(body) }
        }
        server.createContext("/v1/internal/accounts") {
            seenAuth.add(it.requestHeaders.getFirst("Authorization"))
            seenPaths.add(it.requestURI.path)
            seenBodies.add(it.requestBody.readAllBytes().decodeToString())
            val id = it.requestURI.path.split("/")[6]
            val covering = id == "performance"
            val purchase = if (covering) UUID.randomUUID().toString() else id
            val one = """{"id":"$purchase","performedAt":"2026-12-21T10:00:00Z","withdrawalRightEnded":true}"""
            val body = (if (covering) """{"items":[$one]}""" else one).toByteArray()
            it.responseHeaders.add("Content-Type", "application/json")
            it.sendResponseHeaders(status, if (status == 200) body.size.toLong() else -1)
            if (status == 200) it.responseBody.use { out -> out.write(body) } else it.close()
        }
        server.start()
    }

    @AfterEach
    fun stop() = server.stop(0)

    private fun base() = "http://127.0.0.1:${server.address.port}"

    private fun recorder(): BillingPlanPerformance {
        val tokens =
            ClientCredentialsTokens(
                HttpTokenEndpoint("${base()}/token"),
                ServiceClientCredentials("taxfiller-filing-service", "test-secret"),
                "plan-performance:write",
                Clock.fixed(Instant.parse("2026-12-21T10:00:00Z"), ZoneOffset.UTC),
            )
        val billing = BillingRestClient(RestClient.builder().baseUrl(base()).build())
        return BillingPlanPerformance(billing, billing, BillingPlanPerformance.tokenOf(tokens))
    }

    @Test
    fun `the mark goes to billing-service with the client token for the plan-performance scope`() {
        val account = UUID.randomUUID()
        val purchase = UUID.randomUUID()
        recorder().markPerformed(account, purchase) shouldBe true
        seenAuth shouldBe listOf("Bearer t1")
        seenPaths shouldBe listOf("/v1/internal/accounts/$account/plan-purchases/$purchase/performance")
        tokenForms.single() shouldContain "scope=plan-performance%3Awrite"
    }

    @Test
    fun `a refused or failed call is unavailable, without data in the code`() {
        status = 409
        val e = shouldThrow<PlanPerformanceUnavailableException> { recorder().markPerformed(UUID.randomUUID(), UUID.randomUUID()) }
        e.code shouldContain "billing_"
    }

    @Test
    fun `V40 a prepared return goes to billing-service with its year, country and time, and answers how many were marked`() {
        val account = UUID.randomUUID()
        val prepared = PreparedReturn(account, 2026, "BG", Instant.parse("2026-12-21T09:00:00Z"))
        recorder().markCovering(prepared) shouldBe 1
        seenPaths shouldBe listOf("/v1/internal/accounts/$account/plan-purchases/performance")
        seenAuth shouldBe listOf("Bearer t1")
        seenBodies.single() shouldContain "\"taxYear\":2026"
        seenBodies.single() shouldContain "\"country\":\"BG\""
    }

    @Test
    fun `V40 a 4xx billing will not change is not retryable, a refused token and a 5xx are`() {
        val prepared = PreparedReturn(UUID.randomUUID(), 2026, "BG", Instant.parse("2026-12-21T09:00:00Z"))
        mapOf(404 to false, 400 to false, 409 to false, 401 to true, 403 to true, 503 to true).forEach { (code, retry) ->
            status = code
            shouldThrow<PlanPerformanceUnavailableException> { recorder().markCovering(prepared) }.retryable shouldBe retry
        }
    }

    @Test
    fun `without a configured client nothing is called`() {
        val clock = Clock.fixed(Instant.parse("2026-12-21T10:00:00Z"), ZoneOffset.UTC)
        val none = PlanPerformanceConfig().planPerformanceRecorder(PlanPerformanceProperties(), clock)
        shouldThrow<PlanPerformanceUnavailableException> { none.markPerformed(UUID.randomUUID(), UUID.randomUUID()) }.code shouldBe
            "no_service_client"
        val prepared = PreparedReturn(UUID.randomUUID(), 2026, "BG", Instant.parse("2026-12-21T09:00:00Z"))
        shouldThrow<PlanPerformanceUnavailableException> { none.markCovering(prepared) }.retryable shouldBe true
        seenPaths shouldBe emptyList()
    }
}
