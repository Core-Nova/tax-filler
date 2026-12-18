package bg.taxfiller.work

import bg.taxfiller.security.TestTokens
import bg.taxfiller.work.model.PenaltyRisk
import bg.taxfiller.work.model.RuleDeadline
import bg.taxfiller.work.model.RulePenalty
import io.kotest.matchers.shouldBe
import org.junit.jupiter.api.Test
import org.springframework.beans.factory.annotation.Autowired
import org.springframework.boot.test.autoconfigure.web.servlet.AutoConfigureMockMvc
import org.springframework.boot.test.context.SpringBootTest
import org.springframework.context.annotation.Import
import org.springframework.test.context.DynamicPropertyRegistry
import org.springframework.test.context.DynamicPropertySource
import org.springframework.test.web.servlet.MockMvc
import org.springframework.test.web.servlet.get
import java.math.BigDecimal
import java.time.Clock
import java.time.LocalDate

/** The risk score (AF42): the formula, the pack's fine on generated deadlines, `sort=risk` and the flag. */
class PenaltyRiskTest : WorkTestBase() {
    @Autowired lateinit var rulePacks: FakeDeadlineSource

    @Autowired lateinit var clock: Clock

    /** The day the service counts from: its clock is UTC, so the host zone (Europe/Sofia) differs for two hours at night. */
    private val today: LocalDate get() = LocalDate.now(clock)

    @Test
    fun `the score is the fine upper bound over the days left plus one, zero when met or without an amount`() {
        val max = BigDecimal("1000.00")
        PenaltyRisk.score(max, today, "upcoming", today) shouldBe BigDecimal("1000.0000")
        PenaltyRisk.score(max, today.plusDays(9), "upcoming", today) shouldBe BigDecimal("100.0000")
        PenaltyRisk.score(max, today.minusDays(30), "missed", today) shouldBe BigDecimal("1000.0000")
        PenaltyRisk.score(max, today, "met", today) shouldBe BigDecimal("0.0000")
        PenaltyRisk.score(null, today, "upcoming", today) shouldBe BigDecimal("0.0000")
    }

    @Test
    fun `generation copies the pack's fine, the score is read and sort risk puts the costliest nearest first`() {
        val firm = newFirm()
        val partner = partner(firm)
        val entity = someone()
        newJob(partner, extra = mapOf("entityId" to entity, "serviceKey" to "vat_monthly"))
        val vat = RulePenalty("vat_return_late", "VAT act art. 179", BigDecimal("5112.92"), "EUR", true)
        val small = RulePenalty("annual_return_late", "ЗДДФЛ чл. 80", BigDecimal("255.65"), "EUR", true)
        rulePacks.byYear[2033] =
            listOf(
                RuleDeadline("far-vat", setOf("vat_monthly"), "2033-01", today.plusDays(300), vat),
                RuleDeadline("near-small", setOf("vat_monthly"), "2033-02", today.plusDays(2), small),
                RuleDeadline("near-vat", setOf("vat_monthly"), "2033-03", today.plusDays(2), vat),
                RuleDeadline(
                    "no-amount",
                    setOf("vat_monthly"),
                    "2033-04",
                    today.plusDays(1),
                    RulePenalty("x", "КСО чл. 355", null, "EUR", true),
                ),
            )
        post("deadlines/generate?year=2033", partner, emptyMap<String, Any>()).body!!["created"].asInt() shouldBe 4
        val response = get("deadlines?entity=$entity&sort=-risk", partner)
        val items = response.body!!["items"]
        items.map { it["data"]["ruleKey"].asText() } shouldBe listOf("near-vat", "near-small", "far-vat", "no-amount")
        items[0]["data"]["penaltyMax"].asText() shouldBe "5112.92"
        items[0]["data"]["penaltyRef"].asText() shouldBe "VAT act art. 179"
        items[0]["data"]["penaltyVerify"].asBoolean() shouldBe true
        items[0]["data"]["riskScore"].asText() shouldBe "1704.31"
        items[3]["data"].has("penaltyMax") shouldBe false
        items[3]["data"].has("riskScore") shouldBe false
        // the score matches the SQL order: 255.65 / 3 beats the deadline 300 days away, worth 5112.92 / 301
        items[1]["data"]["riskScore"].asText() shouldBe "85.22"
        items[2]["data"]["riskScore"].asText() shouldBe
            BigDecimal("5112.92").divide(BigDecimal(301), 2, java.math.RoundingMode.HALF_UP).toPlainString()
        val id = items[0]["id"].asText()
        get("deadlines/$id", partner).body!!["data"]["riskScore"].asText() shouldBe "1704.31"
        patch("deadlines/$id", partner, get("deadlines/$id", partner).ifMatch(), mapOf("penaltyMax" to "1.00")).status shouldBe 200
        get("deadlines/$id", partner).body!!["data"]["penaltyMax"].asText() shouldBe "5112.92"
    }
}

/** `firm.penalty_risk` off (its default): `sort=risk` is an unknown sort. */
@SpringBootTest(properties = [CONSUMERS_OFF, RELAY_OFF, WORK_ON, SWEEP_OFF])
@AutoConfigureMockMvc
@Import(TestBeans::class)
class PenaltyRiskFlagOffTest {
    companion object {
        @JvmStatic
        @DynamicPropertySource
        fun database(registry: DynamicPropertyRegistry) = databaseProperties(registry)
    }

    @Autowired lateinit var mvc: MockMvc

    @Autowired lateinit var tokens: TestTokens

    @Test
    fun `sort risk is refused with the flag off while the other sorts work`() {
        val token = tokens.member(someone(), someone(), listOf("partner"))
        mvc
            .get("/v1/deadlines?sort=risk") { header("Authorization", "Bearer $token") }
            .andReturn()
            .response.status shouldBe 400
        mvc
            .get("/v1/deadlines?sort=due") { header("Authorization", "Bearer $token") }
            .andReturn()
            .response.status shouldBe 200
    }
}
