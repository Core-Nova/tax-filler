package bg.taxfiller.filing

import bg.taxfiller.contracts.billing.BillingRestClient
import bg.taxfiller.filing.client.BillingPlanPerformance
import bg.taxfiller.filing.model.PlanPerformanceSettings
import bg.taxfiller.filing.repository.PlanPerformanceDueRepository
import bg.taxfiller.filing.service.PlanPerformanceSender
import bg.taxfiller.security.service.ClientCredentialsTokens
import bg.taxfiller.security.service.HttpTokenEndpoint
import bg.taxfiller.security.service.ServiceClientCredentials
import com.fasterxml.jackson.databind.JsonNode
import com.sun.net.httpserver.HttpServer
import io.kotest.matchers.collections.shouldBeEmpty
import io.kotest.matchers.shouldBe
import org.junit.jupiter.api.AfterEach
import org.junit.jupiter.api.BeforeEach
import org.junit.jupiter.api.Test
import org.springframework.beans.factory.annotation.Autowired
import org.springframework.boot.test.autoconfigure.web.servlet.AutoConfigureMockMvc
import org.springframework.boot.test.context.SpringBootTest
import org.springframework.context.annotation.Import
import org.springframework.test.context.DynamicPropertyRegistry
import org.springframework.test.context.DynamicPropertySource
import org.springframework.web.client.RestClient
import java.net.InetSocketAddress
import java.time.Duration
import java.time.Instant
import java.util.UUID
import java.util.concurrent.CopyOnWriteArrayList

/**
 * V40: with `billing.plan_performance` on, the move to `prepared` records the return in `plan_performance_due` in its
 * transaction, and the sender tells billing-service (a stand-in here) afterwards: billing down never fails the move and
 * the row is retried; a repeated preparation keeps one row and sends again (billing keeps the first mark); the call
 * names the case's own taxpayer as the account, never another. Synthetic people and random ids only.
 */
@SpringBootTest(
    properties = [
        "taxfiller.filing.consumer-enabled=false",
        "taxfiller.filing.flags.enabled=billing.plan_performance",
    ],
)
@AutoConfigureMockMvc
@Import(FilingTestBeans::class)
class PlanPerformanceTest : StatusTestBase() {
    companion object {
        @JvmStatic
        @DynamicPropertySource
        fun database(registry: DynamicPropertyRegistry) = registerDatabase(registry)
    }

    @Autowired lateinit var due: PlanPerformanceDueRepository

    private lateinit var billing: HttpServer
    private val calls = CopyOnWriteArrayList<Pair<String, JsonNode>>()

    @Volatile private var billingStatus = 200

    @BeforeEach
    fun startBilling() {
        billing = HttpServer.create(InetSocketAddress("127.0.0.1", 0), 0)
        billing.createContext("/token") {
            val body = """{"access_token":"t1","expires_in":300}""".toByteArray()
            it.responseHeaders.add("Content-Type", "application/json")
            it.sendResponseHeaders(200, body.size.toLong())
            it.responseBody.use { out -> out.write(body) }
        }
        billing.createContext("/v1/internal/accounts") {
            calls.add(it.requestURI.path to json.readTree(it.requestBody.readAllBytes()))
            val body = """{"items":[]}""".toByteArray()
            it.responseHeaders.add("Content-Type", "application/json")
            it.sendResponseHeaders(billingStatus, if (billingStatus == 200) body.size.toLong() else -1)
            if (billingStatus == 200) it.responseBody.use { out -> out.write(body) } else it.close()
        }
        billing.start()
        // rows an interrupted earlier run left open would be sent first; this class is the only one that writes them
        jdbc.sql("update plan_performance_due set done_at = now(), outcome = 'gave_up' where done_at is null").update()
    }

    @AfterEach
    fun stopBilling() = billing.stop(0)

    private fun sender(clock: FakeClock): PlanPerformanceSender {
        val base = "http://127.0.0.1:${billing.address.port}"
        val tokens =
            ClientCredentialsTokens(
                HttpTokenEndpoint("$base/token"),
                ServiceClientCredentials("taxfiller-filing-service", "test-secret"),
                "plan-performance:write",
                clock,
            )
        val client = BillingRestClient(RestClient.builder().baseUrl(base).build())
        val recorder = BillingPlanPerformance(client, client, BillingPlanPerformance.tokenOf(tokens))
        return PlanPerformanceSender(due, recorder, clock, PlanPerformanceSettings(baseBackoffSeconds = 30))
    }

    // test-quality: allow-clock the move to prepared stamps the row with the application's real clock, so the sender's fake clock starts just after it
    private fun justAfterPreparation(): Instant = Instant.now().plusSeconds(1)

    private fun prepared(owner: String): UUID {
        val case = completeCase(owner)
        transition(case.id, bearer(owner), "ready_for_review").andExpect { status { isOk() } }
        transition(case.id, bearer(owner), "prepared").andExpect { status { isOk() } }
        return case.id
    }

    private fun row(caseId: UUID): Map<String, Any?> =
        jdbc
            .sql("select account_id, tax_year, country, attempts, outcome from plan_performance_due where case_id = ?")
            .param(caseId)
            .query()
            .singleRow()

    private fun callsFor(owner: String) = calls.filter { it.first == "/v1/internal/accounts/$owner/plan-purchases/performance" }

    @Test
    fun `the move to prepared is recorded and billing is told afterwards with the case's own taxpayer`() {
        val owner = user()
        val caseId = prepared(owner)
        statusOf(caseId) shouldBe "prepared"
        row(caseId)["account_id"].toString() shouldBe owner
        row(caseId)["outcome"] shouldBe null
        callsFor(owner).shouldBeEmpty()

        sender(FakeClock(justAfterPreparation())).runOnce()
        row(caseId)["outcome"] shouldBe PlanPerformanceSender.OUTCOME_SENT
        val body = callsFor(owner).single().second
        body["taxYear"].asInt() shouldBe cases.find(caseId)!!.taxYear
        body["country"].asText() shouldBe "BG"
        calls.none { it.first.contains(caseId.toString()) } shouldBe true
    }

    @Test
    fun `billing down never fails the preparation, and the row is retried until billing answers`() {
        billingStatus = 503
        val owner = user()
        val caseId = prepared(owner)
        statusOf(caseId) shouldBe "prepared"

        val clock = FakeClock(justAfterPreparation())
        val sender = sender(clock)
        sender.runOnce()
        row(caseId)["attempts"] shouldBe 1
        row(caseId)["outcome"] shouldBe null

        billingStatus = 200
        sender.runOnce()
        row(caseId)["attempts"] shouldBe 1
        clock.advance(Duration.ofMinutes(3))
        sender.runOnce()
        row(caseId)["outcome"] shouldBe PlanPerformanceSender.OUTCOME_SENT
        callsFor(owner).size shouldBe 2
    }

    @Test
    fun `preparing the same return again keeps one row and sends it again, and billing's 404 closes it as not taken`() {
        val owner = user()
        val caseId = prepared(owner)
        val clock = FakeClock(justAfterPreparation())
        sender(clock).runOnce()
        row(caseId)["outcome"] shouldBe PlanPerformanceSender.OUTCOME_SENT

        putAnswer(caseId, bearer(owner)).andExpect { status { isOk() } }
        statusOf(caseId) shouldBe "in_progress"
        transition(caseId, bearer(owner), "ready_for_review").andExpect { status { isOk() } }
        transition(caseId, bearer(owner), "prepared").andExpect { status { isOk() } }
        jdbc
            .sql("select count(*) from plan_performance_due where case_id = ?")
            .param(caseId)
            .query(Int::class.java)
            .single() shouldBe 1
        row(caseId)["outcome"] shouldBe null

        billingStatus = 404
        clock.advance(Duration.ofMinutes(1))
        sender(clock).runOnce()
        row(caseId)["outcome"] shouldBe PlanPerformanceSender.OUTCOME_NOT_TAKEN
        callsFor(owner).size shouldBe 2
    }

    @Test
    fun `moves other than to prepared record nothing`() {
        val owner = user()
        val case = completeCase(owner)
        transition(case.id, bearer(owner), "ready_for_review").andExpect { status { isOk() } }
        transition(case.id, bearer(owner), "abandoned").andExpect { status { isOk() } }
        jdbc
            .sql("select count(*) from plan_performance_due where case_id = ?")
            .param(case.id)
            .query(Int::class.java)
            .single() shouldBe 0
    }
}
