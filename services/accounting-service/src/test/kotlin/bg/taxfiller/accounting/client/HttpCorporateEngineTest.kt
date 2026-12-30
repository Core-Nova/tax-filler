package bg.taxfiller.accounting.client

import bg.taxfiller.accounting.config.timedRestClient
import bg.taxfiller.accounting.mapper.corporate.CorporateEngineMapper
import bg.taxfiller.accounting.metrics.MicrometerAccountingMetrics
import bg.taxfiller.accounting.model.EngineRefusedException
import bg.taxfiller.accounting.model.EngineUnavailableException
import bg.taxfiller.accounting.model.Severity
import bg.taxfiller.accounting.model.corporate.Adjustment
import bg.taxfiller.accounting.model.corporate.Asset
import bg.taxfiller.accounting.model.corporate.CorporateInputs
import bg.taxfiller.accounting.model.corporate.DebtInterest
import bg.taxfiller.accounting.model.corporate.ExpenseTax
import bg.taxfiller.accounting.model.corporate.PersonalUse
import bg.taxfiller.accounting.model.corporate.Statements
import bg.taxfiller.accounting.model.corporate.TaxLoss
import bg.taxfiller.contracts.taxengine.TaxEngineRestClient
import com.fasterxml.jackson.databind.ObjectMapper
import com.fasterxml.jackson.databind.SerializationFeature
import io.kotest.assertions.throwables.shouldThrow
import io.kotest.matchers.shouldBe
import io.micrometer.core.instrument.simple.SimpleMeterRegistry
import org.junit.jupiter.api.AfterEach
import org.junit.jupiter.api.Test
import org.springframework.http.converter.json.Jackson2ObjectMapperBuilder
import java.math.BigDecimal
import java.time.Duration
import java.time.LocalDate

/** tax-engine's company tax over HTTP. `src/test/resources/corporate/return.json` is tax-engine's own answer (rule pack 2026.5.0). */
class HttpCorporateEngineTest {
    private val server = StubServer()
    private val json =
        Jackson2ObjectMapperBuilder
            .json()
            .featuresToDisable(
                SerializationFeature.WRITE_DATES_AS_TIMESTAMPS,
            ).build<ObjectMapper>()

    private val year =
        CorporateInputs(
            statements = Statements(BigDecimal("500000.00"), BigDecimal("380000.00")),
            adjustments = listOf(Adjustment("FINES", "INCREASE", BigDecimal("1000.00"), "глоби")),
            assets =
                listOf(
                    Asset(
                        "Машина",
                        "II",
                        BigDecimal("20000.00"),
                        accounting = BigDecimal("7000.00"),
                        acquiredOn = LocalDate.of(2025, 2, 1),
                    ),
                ),
            otherDepreciation = BigDecimal("3000.00"),
            losses = listOf(TaxLoss(2023, BigDecimal("20000.00"), BigDecimal("5000.00"))),
            interest = DebtInterest(BigDecimal("60000.00"), allExpense = BigDecimal("100000.00")),
            expenseTax = ExpenseTax(personalUse = listOf(PersonalUse("vehicle", BigDecimal("5000.00")))),
        )

    @AfterEach
    fun stop() = server.stop()

    private fun engine(token: String? = "token-1"): HttpCorporateEngine {
        val client = TaxEngineRestClient(timedRestClient("http://127.0.0.1:${server.port}", Duration.ofSeconds(10), json))
        val calls = EngineCalls({ token }, json, MicrometerAccountingMetrics(SimpleMeterRegistry()))
        return HttpCorporateEngine(client, calls, CorporateEngineMapper(json), "BG")
    }

    private fun answer(): String = requireNotNull(javaClass.getResourceAsStream("/corporate/return.json")).use { String(it.readAllBytes()) }

    @Test
    fun `a year goes out with decimals as text and its whole accounting depreciation, and comes back line by line`() {
        server.answer = 200 to answer()
        val result = engine().compute(2026, year)
        server.path shouldBe "/v1/BG/2026/corporate/return/compute"
        server.authorization shouldBe "Bearer token-1"
        val sent = json.readTree(server.body)
        nullsIn(sent) shouldBe emptyList()
        sent["depreciation"]["accounting"].asText() shouldBe "10000.00"
        sent["depreciation"]["assets"][0].has("accounting") shouldBe false
        sent["depreciation"]["assets"][0]["acquiredOn"].asText() shouldBe "2025-02-01"
        sent["statements"]["income"].isTextual shouldBe true
        sent["expenseTax"]["personalUse"][0]["method"].asText() shouldBe "FLAT"
        sent["interest"]["expense"].asText() shouldBe "60000.00"
        sent["interest"]["allExpense"].asText() shouldBe "100000.00"
        result.basis.packVersion shouldBe "2026.5.0"
        result.fileAvailable shouldBe false
        result.result.summary.accountingResult shouldBe BigDecimal("120000.00")
        result.result.workingPaper
            .first { it.key == "ANNUAL_TAX" }
            .amount shouldBe result.result.summary.annualTax
        result.result.losses
            .first { it.year == 2023 }
            .used shouldBe BigDecimal("15000.00")
        result.result.findings
            .map { it.severity }
            .toSet() shouldBe setOf(Severity.WARNING)
        (result.result.due.isEmpty()) shouldBe false
    }

    @Test
    fun `a refusal keeps tax-engine's code, everything that is no answer is an outage`() {
        server.answer = 404 to """{"code":"corporate_not_defined"}"""
        shouldThrow<EngineRefusedException> { engine().compute(2025, year) }.code shouldBe "corporate_not_defined"
        listOf(401 to "{}", 503 to "{}", 200 to "{}", 200 to answer().replace("\"120000.00\"", "\"n/a\"")).forEach {
            server.answer = it
            shouldThrow<EngineUnavailableException> { engine().compute(2026, year) }
        }
        shouldThrow<EngineUnavailableException> { engine(token = null).compute(2026, year) }
    }
}
