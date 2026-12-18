package bg.taxfiller.engine

import bg.taxfiller.engine.rules.DeadlineCalendar
import bg.taxfiller.engine.rules.DeadlinePack
import bg.taxfiller.engine.rules.PackChecksum
import bg.taxfiller.engine.rules.PackPaths
import bg.taxfiller.security.TestTokens
import io.kotest.assertions.throwables.shouldThrow
import io.kotest.matchers.collections.shouldContainExactly
import io.kotest.matchers.collections.shouldHaveSize
import io.kotest.matchers.shouldBe
import io.kotest.matchers.shouldNotBe
import io.kotest.matchers.string.shouldContain
import org.junit.jupiter.api.Test
import org.springframework.beans.factory.annotation.Autowired
import org.springframework.boot.test.autoconfigure.web.servlet.AutoConfigureMockMvc
import org.springframework.boot.test.context.SpringBootTest
import org.springframework.context.annotation.Import
import org.springframework.test.web.servlet.MockMvc
import org.springframework.test.web.servlet.get
import java.time.LocalDate
import java.time.YearMonth

/** AX11: `deadlines.yaml`, its checks at load, the due dates it makes and `GET /v1/{year}/deadlines`. */
class DeadlinePackTest {
    private val pack = DeadlinePack.load(PackPaths.of(2026))

    private fun due(
        key: String,
        period: String,
    ): LocalDate =
        DeadlineCalendar
            .occurrences(pack)
            .single { it.rule.key == key && it.period == period }
            .due

    @Test
    fun `monthly deadlines fall in the following month, December in the next year`() {
        due("vat_return_monthly", "2026-03") shouldBe LocalDate.parse("2026-04-14")
        due("vat_return_monthly", "2026-12") shouldBe LocalDate.parse("2027-01-14")
        due("declaration_1_monthly", "2026-01") shouldBe LocalDate.parse("2026-02-25")
        DeadlineCalendar.occurrences(pack).filter { it.rule.key == "declaration_6_monthly" } shouldHaveSize 12
    }

    @Test
    fun `quarterly advance tax has no fourth quarter and falls on the last day of the next month`() {
        DeadlineCalendar
            .occurrences(pack)
            .filter { it.rule.key == "advance_tax_quarterly" }
            .map { it.period to it.due.toString() } shouldContainExactly
            listOf("2026-Q1" to "2026-04-30", "2026-Q2" to "2026-07-31", "2026-Q3" to "2026-10-31")
    }

    @Test
    fun `annual deadlines fall in the next year and are not moved off a weekend`() {
        due("annual_personal_return", "2026") shouldBe LocalDate.parse("2027-04-30")
        due("annual_corporate_return", "2026") shouldBe LocalDate.parse("2027-06-30")
        // 14 March 2026 is a Saturday: the statutory date is kept, no holiday calendar is applied
        due("vat_return_monthly", "2026-02") shouldBe LocalDate.parse("2026-03-14")
    }

    @Test
    fun `annual statements are published by 30 September, only the no-activity declaration by 30 June`() {
        // Закон за счетоводството чл. 38, ал. 1 (statements) and ал. 9, т. 2 (no activity)
        due("financial_statements_publication", "2026") shouldBe LocalDate.parse("2027-09-30")
        due("no_activity_declaration", "2026") shouldBe LocalDate.parse("2027-06-30")
    }

    @Test
    fun `every deadline kind of 2025 and 2026 names a penalty entry and each entry is used (AF42)`() {
        listOf(2025, 2026).forEach { year ->
            val p = DeadlinePack.load(PackPaths.of(year))
            p.deadlines.forEach { it.penalty shouldNotBe null }
            p.penalties.map { it.key }.toSet() shouldBe p.deadlines.mapNotNull { it.penalty }.toSet()
            p.penalties.all { it.verify } shouldBe true
        }
    }

    @Test
    fun `last day of the month follows the month length`() {
        val rule = pack.deadlines.first { it.key == "advance_tax_quarterly" }
        DeadlineCalendar.dueFor(rule.copy(due = rule.due.copy(monthsAfterPeriod = 2)), YearMonth.of(2027, 12)) shouldBe
            LocalDate.parse("2028-02-29")
    }

    @Test
    fun `every date rule and fine of 2026 is marked verify and no fine amount is made up`() {
        pack.deadlines.all { it.verify } shouldBe true
        pack.penalties.all { it.verify } shouldBe true
        pack.penalties.filter { it.max != null }.map { it.key } shouldContainExactly listOf("annual_return_late", "vat_return_late")
        pack.penalties.first { it.key == "vat_return_late" }.max shouldBe java.math.BigDecimal("5112.92")
        pack.serviceKeysOf("declaration_1_monthly") shouldContainExactly listOf("payroll", "self_insured")
        pack.entityKindsOf("declaration_1_monthly") shouldContainExactly listOf("company", "sole_trader", "person", "association")
    }

    @Test
    fun `a bad section is refused with the reason`() {
        reason(GOOD.replace("period: month", "period: week")) shouldContain "unknown period 'week'"
        reason(GOOD.replace("day: 14", "day: 0")) shouldContain "day must be 1 to 31"
        reason(GOOD.replace("day: 14", "day: 31").replace("monthsAfterPeriod: 1", "monthsAfterPeriod: 2")) shouldContain
            "no such date"
        reason(GOOD.replace("deadlines: [vat]", "deadlines: [vat, unknown]")) shouldContain "unknown deadline 'unknown'"
        reason(GOOD.replace("penalty: late", "penalty: nothing")) shouldContain "unknown penalty 'nothing'"
        reason(GOOD.replace("entityKinds: [company]", "entityKinds: [trust]")) shouldContain "entity kinds"
        reason(GOOD.replace("max: '255.65'", "max: '255.655'")) shouldContain "at most 2 decimals"
        reason(GOOD.replace("min: '10.00'", "min: '300.00'")) shouldContain "min above max"
        reason(GOOD.replace("{ key: other, legalRef: 'Art. 2', verify: true }", "{ key: other, legalRef: 'Art. 2', verify: false }"))
            .shouldContain("no amount and is not marked verify")
        reason(GOOD.replace("serviceKey: vat_monthly", "serviceKey: Vat")) shouldContain "not a catalogue key"
        reason(GOOD.replace("penalty: late", "penalty: late\n    colour: red")) shouldContain "colour"
        reason(
            GOOD.replace(
                "deadlines: [vat] }",
                "deadlines: [vat] }\n  - { serviceKey: vat_monthly, entityKinds: [person], deadlines: [vat] }",
            ),
        ).shouldContain("two obligation services with one key")
        DeadlinePack.parse(GOOD).deadlines shouldHaveSize 1
    }

    @Test
    fun `a deadline no obligation names is refused`() {
        val orphan =
            GOOD.replace(
                "obligations:",
                "  - { key: orphan, title: { bg: 'б', en: 'e' }, period: year, due: { monthsAfterPeriod: 6, day: 30 }, " +
                    "legalRef: 'Art. 3' }\nobligations:",
            )
        reason(orphan) shouldContain "orphan is in no obligation"
    }

    @Test
    fun `the annual return can be replaced until 30 April and corrected once until 30 September, all verify`() {
        val window = DeadlineCalendar.correctionWindows(pack).single()
        window.correction.returnRule shouldBe "annual_personal_return"
        window.period shouldBe "2026"
        window.filingDeadline shouldBe LocalDate.parse("2027-04-30")
        window.correctionLimit shouldBe LocalDate.parse("2027-09-30")
        window.correction.legalRef shouldContain "чл. 53, ал. 2"
        // [verify deadline]: from the skill and the NRA handbook, not the act
        window.correction.verify shouldBe true
    }

    @Test
    fun `a bad correction window is refused with the reason`() {
        val yearly =
            GOOD
                .replace(
                    "obligations:",
                    "  - { key: annual, title: { bg: 'г', en: 'y' }, period: year, due: { monthsAfterPeriod: 4, day: 30 }, " +
                        "legalRef: 'Art. 4' }\nobligations:",
                ).replace("deadlines: [vat] }", "deadlines: [vat, annual] }")
        val withCorrection = { rule: String, months: Int ->
            "$yearly\ncorrections:\n  - { returnRule: $rule, correctionDue: { monthsAfterPeriod: $months, day: 30 }, legalRef: 'Art. 5' }"
        }
        DeadlinePack.parse(withCorrection("annual", 9)).corrections shouldHaveSize 1
        reason(withCorrection("missing", 9)) shouldContain "unknown deadline 'missing'"
        reason(withCorrection("vat", 9)) shouldContain "only a yearly return"
        reason(withCorrection("annual", 4)) shouldContain "must be after the return's deadline"
        val twice = "\n  - { returnRule: annual, correctionDue: { monthsAfterPeriod: 10, day: 30 }, legalRef: 'A' }"
        reason(withCorrection("annual", 9) + twice) shouldContain "two corrections with one key"
    }

    private fun reason(yaml: String): String = shouldThrow<IllegalArgumentException> { DeadlinePack.parse(yaml) }.message!!

    private companion object {
        val GOOD =
            """
            taxYear: 2026
            currency: EUR
            deadlines:
              - key: vat
                title: { bg: 'ДДС', en: 'VAT' }
                period: month
                due: { monthsAfterPeriod: 1, day: 14 }
                legalRef: 'Art. 1'
                penalty: late
            obligations:
              - { serviceKey: vat_monthly, entityKinds: [company], deadlines: [vat] }
            penalties:
              - { key: late, legalRef: 'Art. 2', min: '10.00', max: '255.65', verify: true }
              - { key: other, legalRef: 'Art. 2', verify: true }
            """.trimIndent()
    }
}

@SpringBootTest
@AutoConfigureMockMvc
@Import(EngineTokenConfig::class)
class DeadlinesApiTest {
    @Autowired lateinit var mvc: MockMvc

    @Autowired lateinit var tokens: TestTokens

    private fun get(path: String) = mvc.get(path) { header("Authorization", "Bearer ${tokens.user("user-1")}") }

    @Test
    fun `the deadlines of 2026 in the shape work-service reads`() {
        get("/v1/BG/2026/deadlines").andExpect {
            status { isOk() }
            jsonPath("$.taxYear") { value(2026) }
            jsonPath("$.currency") { value("EUR") }
            jsonPath("$.packChecksum") { value(PackChecksum.of(PackPaths.of(2026))) }
            jsonPath("$.nonWorkingDaysApplied") { value(false) }
            jsonPath("$.deadlines[0].ruleKey") { value("vat_return_monthly") }
            jsonPath("$.deadlines[0].serviceKeys[0]") { value("vat_monthly") }
            jsonPath("$.deadlines[0].period") { value("2026-01") }
            jsonPath("$.deadlines[0].due") { value("2026-02-14") }
            jsonPath("$.deadlines[0].verify") { value(true) }
            jsonPath("$.deadlines[?(@.ruleKey == 'annual_personal_return')].due") { value("2027-04-30") }
            jsonPath("$.obligations[0].serviceKey") { value("vat_monthly") }
            jsonPath("$.penalties[?(@.key == 'annual_return_late')].max") { value("255.65") }
            jsonPath("$.penalties[1].key") { value("vat_return_late") }
            jsonPath("$.penalties[?(@.key == 'vat_return_late')].max") { value("5112.92") }
            jsonPath("$.penalties[?(@.key == 'vat_return_late')].interest") { isNotEmpty() }
            jsonPath("$.corrections[0].returnRule") { value("annual_personal_return") }
            jsonPath("$.corrections[0].period") { value("2026") }
            jsonPath("$.corrections[0].filingDeadline") { value("2027-04-30") }
            jsonPath("$.corrections[0].correctionLimit") { value("2027-09-30") }
            jsonPath("$.corrections[0].verify") { value(true) }
        }
    }

    @Test
    fun `a year without a pack is 404 and a token is required`() {
        get("/v1/BG/2019/deadlines").andExpect {
            status { isNotFound() }
            jsonPath("$.code") { value("tax_year_not_supported") }
        }
        mvc.get("/v1/BG/2026/deadlines").andExpect { status { isUnauthorized() } }
    }

    private fun asService(
        path: String,
        token: String,
    ) = mvc.get(path) { header("Authorization", "Bearer $token") }

    @Test
    fun `filing-service's reminder job reads them with its own machine token, and with nothing else (P06)`() {
        val filing = "taxfiller-filing-service"
        asService("/v1/BG/2026/deadlines", tokens.service(filing, setOf("deadlines:read"), "tax-engine")).andExpect {
            status { isOk() }
        }
        asService("/v1/BG/2026/deadlines", tokens.service(filing, setOf("flags:read"), "tax-engine")).andExpect {
            status { isForbidden() }
            jsonPath("$.code") { value("service_scope_required") }
        }
        // a machine token for another service is no token here; on a route without a service call it is refused
        asService("/v1/BG/2026/deadlines", tokens.service(filing, setOf("deadlines:read"), "identity-service")).andExpect {
            status { isUnauthorized() }
        }
        asService("/v1/jurisdictions", tokens.service(filing, setOf("deadlines:read"), "tax-engine")).andExpect {
            status { isForbidden() }
            jsonPath("$.code") { value("service_route_required") }
        }
    }
}
