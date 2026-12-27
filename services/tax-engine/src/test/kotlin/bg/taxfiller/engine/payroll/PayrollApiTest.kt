package bg.taxfiller.engine.payroll

import bg.taxfiller.engine.EngineTokenConfig
import bg.taxfiller.engine.model.PayrollAbsence
import bg.taxfiller.engine.model.PayrollItem
import bg.taxfiller.engine.payroll.PayrollFixtures.month
import bg.taxfiller.engine.vat.ContractShape
import bg.taxfiller.security.TestTokens
import com.fasterxml.jackson.databind.JsonNode
import com.fasterxml.jackson.databind.ObjectMapper
import io.kotest.matchers.collections.shouldBeEmpty
import io.kotest.matchers.shouldBe
import org.junit.jupiter.api.Test
import org.springframework.beans.factory.annotation.Autowired
import org.springframework.boot.test.autoconfigure.web.servlet.AutoConfigureMockMvc
import org.springframework.boot.test.context.SpringBootTest
import org.springframework.context.annotation.Import
import org.springframework.http.MediaType
import org.springframework.test.web.servlet.MockMvc
import org.springframework.test.web.servlet.ResultActionsDsl
import org.springframework.test.web.servlet.get
import org.springframework.test.web.servlet.post
import java.math.BigDecimal
import java.time.LocalDate

/** TX11: the four payroll endpoints over HTTP, their shapes against the contract and their refusals. */
@SpringBootTest
@AutoConfigureMockMvc
@Import(EngineTokenConfig::class)
class PayrollApiTest {
    @Autowired lateinit var mvc: MockMvc

    @Autowired lateinit var tokens: TestTokens

    @Autowired lateinit var json: ObjectMapper

    private fun post(
        path: String,
        body: Any,
    ): ResultActionsDsl =
        mvc.post("/v1/BG/2026/payroll/$path") {
            header("Authorization", "Bearer ${tokens.user("user-1")}")
            contentType = MediaType.APPLICATION_JSON
            content = body as? String ?: json.writeValueAsString(body)
        }

    private fun get(path: String) = mvc.get(path) { header("Authorization", "Bearer ${tokens.user("user-1")}") }

    private fun ResultActionsDsl.body(): JsonNode {
        andExpect { status { isOk() } }
        return json.readTree(andReturn().response.contentAsByteArray)
    }

    private fun ResultActionsDsl.refused(
        status: Int,
        code: String,
    ): String {
        andExpect {
            status { isEqualTo(status) }
            jsonPath("$.code") { value(code) }
        }
        return andReturn().response.contentAsString
    }

    @Test
    fun `the layout has the tables, codes and checks a screen draws`() {
        val body = get("/v1/BG/2026/payroll/layout").body()
        ContractShape.problems("PayrollLayout", body).shouldBeEmpty()
        body.path("floors").size() shouldBe 86
        body.path("activities").size() shouldBe 87
        body.path("periods").map { it.path("cap").textValue() } shouldBe listOf("2111.64", "2300.00")
        val floor = body.path("floors").first { it.path("row").intValue() == 58 }.path("values")
        floor.path("2026-01").first().textValue() shouldBe "664.17"
        floor.path("2026-08").first().textValue() shouldBe "1129.00"
    }

    @Test
    fun `a month is computed with its explanations`() {
        val input =
            month.copy(
                absences = listOf(PayrollAbsence("EMPLOYER_SICK", 2), PayrollAbsence("SICK_BENEFIT", 3)),
                items = listOf(PayrollItem("BONUS", BigDecimal("100.00"))),
            )
        val body = post("compute", input).body()
        ContractShape.problems("PayrollResult", body).shouldBeEmpty()
        body.path("verify").map { it.path("key").textValue() }.containsAll(listOf("sick_pay_tax", "health_proration")) shouldBe true
        val plain = post("compute", month).body()
        plain.path("totals").path("net").textValue() shouldBe "1233.81"
        plain.path("verify").none { it.path("key").textValue() == "sick_pay_tax" } shouldBe true
    }

    @Test
    fun `a civil contract is computed`() {
        val body =
            post(
                "civil-contracts/compute",
                """{"period":"2026-09","kind":"307","amount":"1000.00","birthGroup":"AFTER_1959"}""",
            ).body()
        ContractShape.problems("CivilContractResult", body).shouldBeEmpty()
        body.path("result").path("paidOut").textValue() shouldBe "844.13"
    }

    @Test
    fun `declarations are data and say that there is no file`() {
        // the numbers of the fixtures are nobody's, so the country's check digits refuse them: a finding, not an error
        val body = post("declarations", PayrollFixtures.declarations(PayrollFixtures.entry())).body()
        ContractShape.problems("PayrollDeclarations", body).shouldBeEmpty()
        body.path("fileAvailable").booleanValue() shouldBe false
        body
            .path("fileNote")
            .path("bg")
            .textValue()
            .contains("не се създава") shouldBe true
        body.path("declaration6").size() shouldBe 2
        val findings = body.path("findings")
        findings.filter { it.path("code").textValue() == "D1-01" }.all { it.path("ref").textValue() == "a" } shouldBe true
        findings.toString().contains(PayrollFixtures.PERSON) shouldBe false
    }

    @Test
    fun `a wrong request is refused and its values are never repeated`() {
        post("compute", month.copy(period = "2026-13")).refused(400, "payroll_period_invalid")
        post("compute", month.copy(period = "2027-01")).refused(400, "payroll_period_outside_year")
        post("compute", month.copy(items = listOf(PayrollItem("SECRET_KIND", BigDecimal("1.00")))))
            .refused(400, "payroll_code_unknown")
            .contains("SECRET_KIND") shouldBe false
        post("compute", month.copy(basicPay = BigDecimal("-1.00"))).refused(400, "payroll_value_invalid")
        post("compute", month.copy(contract = month.contract.copy(category = 4))).refused(400, "payroll_value_invalid")
        post(
            "compute",
            month.copy(contract = month.contract.copy(endedOn = LocalDate.of(2026, 10, 31))),
        ).refused(400, "payroll_value_invalid")
        post("compute", json.writeValueAsString(month).replaceFirst("\"1500.00\"", "\"1500.005\""))
            .andExpect { status { isBadRequest() } }
        val entry = PayrollFixtures.entry()
        post("declarations", PayrollFixtures.declarations(entry, entry)).refused(400, "payroll_entry_invalid")
        post("declarations", PayrollFixtures.declarations(entry).copy(period = "2026-10")).refused(400, "payroll_entry_invalid")
        post("declarations", PayrollFixtures.declarations(entry).copy(paidIn = "December")).refused(400, "payroll_period_invalid")
    }

    @Test
    fun `a pack without payroll rules has none, and a token is needed`() {
        get("/v1/BG/2025/payroll/layout").refused(404, "payroll_not_defined")
        mvc.get("/v1/BG/2026/payroll/layout").andExpect { status { isUnauthorized() } }
    }
}
