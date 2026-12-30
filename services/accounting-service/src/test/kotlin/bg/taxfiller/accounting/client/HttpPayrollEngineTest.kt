package bg.taxfiller.accounting.client

import bg.taxfiller.accounting.config.timedRestClient
import bg.taxfiller.accounting.metrics.MicrometerAccountingMetrics
import bg.taxfiller.accounting.model.EngineRefusedException
import bg.taxfiller.accounting.model.EngineUnavailableException
import bg.taxfiller.accounting.model.Severity
import bg.taxfiller.accounting.model.payroll.AccountSum
import bg.taxfiller.contracts.taxengine.TaxEngineRestClient
import com.fasterxml.jackson.databind.JsonNode
import com.fasterxml.jackson.databind.ObjectMapper
import com.fasterxml.jackson.databind.SerializationFeature
import io.kotest.assertions.throwables.shouldThrow
import io.kotest.matchers.collections.shouldContain
import io.kotest.matchers.collections.shouldContainExactly
import io.kotest.matchers.shouldBe
import io.micrometer.core.instrument.simple.SimpleMeterRegistry
import org.junit.jupiter.api.AfterEach
import org.junit.jupiter.api.Test
import org.springframework.http.converter.json.Jackson2ObjectMapperBuilder
import java.math.BigDecimal
import java.time.Duration
import java.time.LocalDate

/**
 * tax-engine's payroll over HTTP. The answers in `src/test/resources/payroll` are tax-engine's own (rule pack 2026.3.0)
 * to exactly these questions, the long lists of the layout left out.
 */
class HttpPayrollEngineTest {
    private val server = StubServer()
    private val json =
        Jackson2ObjectMapperBuilder
            .json()
            .featuresToDisable(
                SerializationFeature.WRITE_DATES_AS_TIMESTAMPS,
            ).build<ObjectMapper>()
    private val registry = SimpleMeterRegistry()

    @AfterEach
    fun stop() = server.stop()

    private fun engine(token: String? = "token-1"): HttpPayrollEngine {
        val client = TaxEngineRestClient(timedRestClient("http://127.0.0.1:${server.port}", Duration.ofSeconds(10), json))
        val calls = EngineCalls({ token }, json, MicrometerAccountingMetrics(registry))
        return HttpPayrollEngine(PayrollOperations(client, client, client, client), calls, "BG")
    }

    private fun answer(name: String): String =
        requireNotNull(javaClass.getResourceAsStream("/payroll/$name.json")).use { String(it.readAllBytes()) }

    private fun sent(): JsonNode = json.readTree(server.body).also { nullsIn(it) shouldBe emptyList() }

    private fun outcome(
        operation: String,
        outcome: String,
    ) = registry.counter("accounting.engine.calls", "operation", operation, "outcome", outcome).count()

    @Test
    fun `a contract is asked in the contract's codes with decimals as text and no name`() {
        server.answer = 200 to answer("compute")
        val pay = engine().compute(PayrollRequests.pay)
        server.path shouldBe "/v1/BG/2026/payroll/compute"
        server.authorization shouldBe "Bearer token-1"
        val sent = sent()
        sent["period"].asText() shouldBe "2026-06"
        sent["basicPay"].isTextual shouldBe true
        sent["contract"]["agreedDailyHours"].asText() shouldBe "4"
        sent["seniority"]["fullYears"].asInt() shouldBe 3
        sent["comparison"]["unpaidDaysBefore"].asInt() shouldBe 1
        sent.has("person") shouldBe false
        pay.totals.net shouldBe BigDecimal("1143.01")
        pay.days.worked shouldBe 20
        pay.lines.map { it.kind } shouldContainExactly listOf("BASIC", "SENIORITY", "BONUS")
        pay.insurable.amount shouldBe BigDecimal("1488.19")
        pay.pack.packVersion shouldBe "2026.3.0"
        outcome("payroll_compute", "ok") shouldBe 1.0
    }

    @Test
    fun `a payment under a civil contract comes back with its expenses and insurance`() {
        server.answer = 200 to answer("civil")
        val civil = engine().computeCivil(PayrollRequests.civil.copy(reducedCapacity = true))
        server.path shouldBe "/v1/BG/2026/payroll/civil-contracts/compute"
        sent()["kind"].asText() shouldBe "307"
        sent()["reducedCapacity"].asBoolean() shouldBe true
        civil.insurance shouldBe "insured"
        civil.paidOut shouldBe BigDecimal("844.13")
        civil.payerCost shouldBe BigDecimal("1118.65")
        // an answer of an engine that does not say them yet
        civil.findings shouldBe emptyList()
    }

    @Test
    fun `declarations name each person's kind of number and say that there is no file`() {
        server.answer = 200 to answer("declarations")
        val answer = engine().declarations(PayrollRequests.declarations)
        server.path shouldBe "/v1/BG/2026/payroll/declarations"
        val sent = sent()
        sent["entries"].map { it["person"]["identifierCode"].asText() } shouldContainExactly listOf("0", "2")
        sent["entries"][0]["register"]["startedOn"].asText() shouldBe "2026-01-01"
        sent["activeContracts"].size() shouldBe 2
        // tax-engine takes no null here
        sent["taxPaid"][0]["advance"].asText() shouldBe "0"
        answer.fileAvailable shouldBe false
        answer.declaration1.map { it.ref } shouldContainExactly listOf("contract-1", "payment-1")
        answer.declaration6.map { it.paymentKind } shouldContainExactly listOf("4", "5", "8")
        answer.accounts shouldContain AccountSum("tax", BigDecimal("90.00"))
        val finding = answer.findings.single()
        finding.severity shouldBe Severity.BLOCKS_FILING
        finding.ref shouldBe "contract-1"
    }

    @Test
    fun `days are counted by the pack's calendar, which has to add up`() {
        server.answer = 200 to answer("layout")
        val calendar = engine().calendar(2026)
        server.path shouldBe "/v1/BG/2026/payroll/layout"
        calendar.works(LocalDate.of(2026, 3, 3)) shouldBe false
        calendar.works(LocalDate.of(2026, 3, 4)) shouldBe true
        server.answer =
            200 to answer("layout").replace("2026-03-03", "2026-03-04").replaceFirst("\"workingDays\": 20", "\"workingDays\": 19")
        shouldThrow<EngineUnavailableException> { engine().calendar(2026) }
    }

    @Test
    fun `a refusal keeps tax-engine's code, everything that is no answer is an outage`() {
        server.answer = 400 to """{"code":"payroll_code_unknown"}"""
        shouldThrow<EngineRefusedException> { engine().compute(PayrollRequests.pay) }.code shouldBe "payroll_code_unknown"
        listOf(401 to "{}", 429 to "{}", 503 to "{}", 200 to "{}", 200 to answer("compute").replace("\"1143.01\"", "\"n/a\"")).forEach {
            server.answer = it
            shouldThrow<EngineUnavailableException> { engine().compute(PayrollRequests.pay) }
        }
        shouldThrow<EngineUnavailableException> { engine(token = null).declarations(PayrollRequests.declarations) }
        outcome("payroll_compute", "unavailable") shouldBe 5.0
        outcome("payroll_compute", "refused") shouldBe 1.0
    }
}
