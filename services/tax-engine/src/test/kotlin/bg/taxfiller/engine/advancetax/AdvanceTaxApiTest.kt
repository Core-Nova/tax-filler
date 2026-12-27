package bg.taxfiller.engine.advancetax

import bg.taxfiller.engine.EngineTokenConfig
import bg.taxfiller.engine.vat.ContractShape
import bg.taxfiller.security.TestTokens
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

/** TX23: the endpoint with the flag on, its shape against the contract and its refusals. */
@SpringBootTest(properties = ["taxfiller.engine.registry.flags.enabled=portal.advance_tax"])
@AutoConfigureMockMvc
@Import(EngineTokenConfig::class)
class AdvanceTaxApiTest {
    @Autowired lateinit var mvc: MockMvc

    @Autowired lateinit var tokens: TestTokens

    @Autowired lateinit var json: ObjectMapper

    private fun compute(body: String): ResultActionsDsl = mvc.computeAdvanceTax(tokens, body)

    private fun refused(
        body: String,
        code: String,
    ): String =
        compute(body)
            .andExpect {
                status { isBadRequest() }
                jsonPath("$.code") { value(code) }
            }.andReturn()
            .response.contentAsString

    @Test
    fun `the layout has the kinds with their expenses and the date of each quarter`() {
        val answer = mvc.advanceTaxLayout(tokens).andExpect { status { isOk() } }
        val body = json.readTree(answer.andReturn().response.contentAsByteArray)
        ContractShape.problems("AdvanceTaxLayout", body).shouldBeEmpty()
        val fee = body.path("kinds").first { it.path("code").textValue() == "307" }
        fee.path("expensePercent").textValue() shouldBe "25"
        fee.at("/groupName/en").textValue() shouldBe "Income from other economic activity"
        body.path("quarters").map { it.at("/due/due").textValue() } shouldBe listOf("2026-04-30", "2026-07-31", "2026-10-31", null)
        body.at("/quarters/2/due/effectiveDue").textValue() shouldBe "2026-11-02"
        body.at("/noAdvance/en").textValue().contains("fourth quarter") shouldBe true
    }

    @Test
    fun `quarters are computed and say that there is no file`() {
        val answer =
            compute(
                """{"quarters":[{"quarter":1,"contributions":"600.00","incomes":[{"kind":"306","amount":"3000.00"},
                   {"kind":"401","amount":"900.00"}]},{"quarter":4,"incomes":[{"kind":"306","amount":"10.00"}]}]}""",
            ).andExpect { status { isOk() } }
        val body = json.readTree(answer.andReturn().response.contentAsByteArray)
        ContractShape.problems("AdvanceTaxResult", body).shouldBeEmpty()
        body.at("/quarters/0/toPay").textValue() shouldBe "246.00"
        body.at("/quarters/1/due").isNull shouldBe true
        body.at("/form/fileAvailable").booleanValue() shouldBe false
        body.path("verify").map { it.path("key").textValue() } shouldBe listOf("rounding", "shared_contributions", "form_cells")
    }

    @Test
    fun `a wrong request is refused and its values are never repeated`() {
        refused("""{"quarters":[]}""", "advance_tax_input_invalid")
        refused("""{"quarters":[{"quarter":5}]}""", "advance_tax_input_invalid")
        refused("""{"quarters":[{"quarter":1},{"quarter":1}]}""", "advance_tax_input_invalid")
        refused("""{"quarters":[{"quarter":1,"paid":"-7.77"}]}""", "advance_tax_input_invalid").contains("7.77") shouldBe false
        refused("""{"quarters":[{"quarter":1,"incomes":[{"kind":"SECRET","amount":"1.00"}]}]}""", "advance_tax_kind_unknown")
            .contains("SECRET") shouldBe false
    }

    @Test
    fun `a year without the rules is 404 and no token is 401`() {
        mvc.computeAdvanceTax(tokens, """{"quarters":[{"quarter":1}]}""", "XT/2026").andExpect { status { isNotFound() } }
        mvc.advanceTaxLayout(tokens, "XT/2026").andExpect { status { isNotFound() } }
        mvc.get("/v1/BG/2026/advance-tax/layout").andExpect { status { isUnauthorized() } }
        mvc.post("/v1/BG/2026/advance-tax/compute") { contentType = MediaType.APPLICATION_JSON }.andExpect { status { isUnauthorized() } }
    }
}

/** TX23: with flag `portal.advance_tax` off, its default, the endpoints are not there. */
@SpringBootTest
@AutoConfigureMockMvc
@Import(EngineTokenConfig::class)
class AdvanceTaxFlagOffTest {
    @Autowired lateinit var mvc: MockMvc

    @Autowired lateinit var tokens: TestTokens

    @Test
    fun `both endpoints are 404 while the flag is off`() {
        mvc.advanceTaxLayout(tokens).andExpect {
            status { isNotFound() }
            jsonPath("$.code") { value("not_found") }
        }
        mvc.computeAdvanceTax(tokens, """{"quarters":[{"quarter":1}]}""").andExpect {
            status { isNotFound() }
            jsonPath("$.code") { value("not_found") }
        }
    }
}

private fun MockMvc.advanceTaxLayout(
    tokens: TestTokens,
    pack: String = "BG/2026",
): ResultActionsDsl = get("/v1/$pack/advance-tax/layout") { header("Authorization", "Bearer ${tokens.user("user-1")}") }

private fun MockMvc.computeAdvanceTax(
    tokens: TestTokens,
    body: String,
    pack: String = "BG/2026",
): ResultActionsDsl =
    post("/v1/$pack/advance-tax/compute") {
        header("Authorization", "Bearer ${tokens.user("user-1")}")
        contentType = MediaType.APPLICATION_JSON
        content = body
    }
