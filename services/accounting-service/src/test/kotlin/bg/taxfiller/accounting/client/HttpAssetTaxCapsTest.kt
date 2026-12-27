package bg.taxfiller.accounting.client

import bg.taxfiller.accounting.config.timedRestClient
import bg.taxfiller.accounting.metrics.MicrometerAccountingMetrics
import bg.taxfiller.accounting.model.books.ConditionalRate
import bg.taxfiller.contracts.taxengine.TaxEngineRestClient
import com.fasterxml.jackson.databind.ObjectMapper
import io.kotest.matchers.collections.shouldContainExactly
import io.kotest.matchers.shouldBe
import io.micrometer.core.instrument.simple.SimpleMeterRegistry
import org.junit.jupiter.api.AfterEach
import org.junit.jupiter.api.Test
import org.springframework.http.converter.json.Jackson2ObjectMapperBuilder
import java.math.BigDecimal
import java.time.Duration
import java.time.LocalDate

/** The asset categories over HTTP: the highest rates with their conditions, and that no answer never fails a plan. */
class HttpAssetTaxCapsTest {
    private val server = StubServer()
    private val json = Jackson2ObjectMapperBuilder.json().build<ObjectMapper>()
    private val registry = SimpleMeterRegistry()

    @AfterEach
    fun stop() = server.stop()

    private fun caps(token: String? = "token-1"): HttpAssetTaxCaps {
        val client = TaxEngineRestClient(timedRestClient("http://127.0.0.1:${server.port}", Duration.ofSeconds(10), json))
        return HttpAssetTaxCaps(client, EngineCalls({ token }, json, MicrometerAccountingMetrics(registry)), "BG")
    }

    private fun calls(outcome: String) =
        registry.counter("accounting.engine.calls", "operation", "corporate_layout", "outcome", outcome).count()

    @Test
    fun `a category has its usual rate and the higher ones a condition allows`() {
        server.answer = 200 to LAYOUT
        val rules = caps().of(2026..2026)
        server.path shouldBe "/v1/BG/2026/corporate/layout"
        server.authorization shouldBe "Bearer token-1"
        val cars = rules.capOf(2026, "V")!!
        cars.yearlyRate shouldBe BigDecimal("25")
        cars.packVersion shouldBe "2026.5.0"
        cars.conditional shouldContainExactly listOf(ConditionalRate(BigDecimal("50"), LocalDate.of(2026, 1, 1)))
        cars.highest(LocalDate.of(2025, 12, 31)) shouldBe BigDecimal("25")
        cars.highest(LocalDate.of(2026, 1, 1)) shouldBe BigDecimal("50")
        val limited = rules.capOf(2026, "VI")!!
        limited.yearlyRate.signum() shouldBe 0
        limited.highest(LocalDate.of(2026, 1, 1)) shouldBe BigDecimal("33.33")
        rules.capOf(2026, "X") shouldBe null
        rules.capOf(2025, "V") shouldBe null
        calls("ok") shouldBe 1.0
    }

    @Test
    fun `years are asked from the last one back, and the second without company tax rules ends the walk`() {
        server.answer = 404 to """{"code":"corporate_not_defined","status":404}"""
        caps().of(2010..2026).capOf(2026, "V") shouldBe null
        calls("refused") shouldBe 2.0
        server.path shouldBe "/v1/BG/2025/corporate/layout"
    }

    @Test
    fun `an engine that does not answer is asked once and leaves the rate unchecked`() {
        server.answer = 503 to """{"code":"down","status":503}"""
        caps().of(2010..2026).capOf(2026, "V") shouldBe null
        calls("unavailable") shouldBe 1.0
        server.answer = 200 to """{"assetCategories":"nonsense"}"""
        caps().of(2025..2026).capOf(2026, "V") shouldBe null
        calls("unavailable") shouldBe 2.0
        caps(token = null).of(2026..2026).capOf(2026, "V") shouldBe null
        caps().of(IntRange.EMPTY).capOf(2026, "V") shouldBe null
    }

    private companion object {
        const val LAYOUT =
            """{"basis":{"taxYear":2026,"currency":"EUR","packVersion":"2026.5.0","packChecksum":"c","verify":[],"notChecked":[]},
            "fileAvailable":false,"fileNote":{"bg":"а","en":"a"},"entityKinds":[],"adjustments":[],
            "assetCategories":[
              {"code":"V","name":{"bg":"Автомобили","en":"Cars"},"percent":"25","minYears":null,
               "options":[{"code":"electric","name":{"bg":"е","en":"e"},"percent":"50","acquiredFrom":"2026-01-01"}]},
              {"code":"VI","name":{"bg":"Ограничен срок","en":"Limited"},"percent":null,"minYears":3,"options":[]}],
            "donationKinds":[],"socialKinds":[],"useKinds":[],"paymentKinds":[],"sizes":[],"instalments":[]}"""
    }
}
