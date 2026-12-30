package bg.taxfiller.engine.corporate

import bg.taxfiller.engine.EngineTokenConfig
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

/** TX13: the five company tax endpoints over HTTP, their shapes against the contract and their refusals. */
@SpringBootTest
@AutoConfigureMockMvc
@Import(EngineTokenConfig::class)
class CorporateApiTest {
    @Autowired lateinit var mvc: MockMvc

    @Autowired lateinit var tokens: TestTokens

    @Autowired lateinit var json: ObjectMapper

    private fun post(
        path: String,
        body: String,
    ): ResultActionsDsl =
        mvc.post("/v1/BG/2026/corporate/$path") {
            header("Authorization", "Bearer ${tokens.user("user-1")}")
            contentType = MediaType.APPLICATION_JSON
            content = body
        }

    private fun get(path: String) = mvc.get(path) { header("Authorization", "Bearer ${tokens.user("user-1")}") }

    private fun ResultActionsDsl.body(): JsonNode {
        andExpect { status { isOk() } }
        return json.readTree(andReturn().response.contentAsByteArray)
    }

    private fun refused(
        path: String,
        body: String,
        code: String,
    ): String =
        post(path, body)
            .andExpect {
                status { isBadRequest() }
                jsonPath("$.code") { value(code) }
            }.andReturn()
            .response.contentAsString

    private fun yearly(more: String = ""): String =
        """{"entityKind":"company","statements":{"income":"300000.00","expenses":"200000.00"}$more}"""

    @Test
    fun `the layout has the lists the forms are drawn from`() {
        val body = get("/v1/BG/2026/corporate/layout").body()
        ContractShape.problems("CorporateLayout", body).shouldBeEmpty()
        body.path("adjustments").size() shouldBe 20
        body.path("assetCategories").size() shouldBe 7
        body.path("fileAvailable").booleanValue() shouldBe false
    }

    @Test
    fun `a full return has the shape of the contract`() {
        val body =
            post(
                "return/compute",
                yearly(
                    ""","adjustments":[{"code":"UNUSED_LEAVE","direction":"INCREASE","amount":"100.00"}],
                       "depreciation":{"accounting":"10.00","assets":[{"ref":"a","category":"II","taxValue":"1000.00"}]},
                       "donations":[{"kind":"other","amount":"5.00"}],"interest":{"expense":"900000.00"},
                       "losses":[{"year":2025,"amount":"5000000.00"}],
                       "expenseTax":{"representative":"10.00","personalUse":[{"kind":"vehicle","cost":"100.00"}]},
                       "advances":{"kind":"QUARTERLY","declared":"0.00","paid":"0.00"},"relief":"1.00"""",
                ),
            ).body()
        ContractShape.problems("CorporateReturnResult", body).shouldBeEmpty()
        body.at("/fileNote/bg").textValue().contains("не се създава") shouldBe true
        body.at("/basis/verify").map { it.path("key").textValue() } shouldBe listOf("form_rows", "asset_threshold")
        val low = post("return/compute", yearly(""","advances":{"kind":"MONTHLY","declared":"0.00","paid":"0.00"}""")).body()
        ContractShape.problems("CorporateReturnResult", low).shouldBeEmpty()
        low.at("/result/interest/base").textValue() shouldBe "10000.00"
    }

    @Test
    fun `instalments, withholding tax and size have the shape of the contract`() {
        val advances =
            post(
                "advances/compute",
                """{"entityKind":"company","forecastProfit":"120000.00","netSalesTwoYearsBefore":"200000.00","expectedProfit":"900000.00"}""",
            ).body()
        ContractShape.problems("CorporateAdvancesResult", advances).shouldBeEmpty()
        advances.at("/result/total").textValue() shouldBe "9000.00"
        val unknown = post("advances/compute", """{"entityKind":"company","forecastProfit":"1.00"}""").body()
        ContractShape.problems("CorporateAdvancesResult", unknown).shouldBeEmpty()
        val withholding =
            post(
                "withholding/compute",
                """{"payments":[{"ref":"a","kind":"dividend_individual","date":"2026-05-20","amount":"1000.00"}]}""",
            ).body()
        ContractShape.problems("CorporateWithholdingResult", withholding).shouldBeEmpty()
        withholding.at("/result/tax").textValue() shouldBe "50.00"
        val size =
            post(
                "size/compute",
                """{"entityKind":"company","years":[{"year":2026,"assets":"1.00","netSales":"1.00","staff":1}]}""",
            ).body()
        ContractShape.problems("CorporateSizeResult", size).shouldBeEmpty()
        size.at("/result/category").textValue() shouldBe "micro"
    }

    @Test
    fun `a wrong request is refused and its values are never repeated`() {
        val path = "return/compute"
        refused(path, yearly().replace("company", "SECRET"), "corporate_code_unknown").contains("SECRET") shouldBe false
        refused(path, yearly(""","relief":"-7.77""""), "corporate_value_invalid").contains("7.77") shouldBe false
        refused(
            path,
            yearly(""","adjustments":[{"code":"LOSS","direction":"DECREASE","amount":"1.00"}]"""),
            "corporate_adjustment_direction",
        )
        refused(path, yearly(""","losses":[{"year":2026,"amount":"1.00"}]"""), "corporate_value_invalid")
        refused(path, yearly(""","openDifferences":[{"code":"FINES","amount":"1.00"}]"""), "corporate_code_unknown")
        refused(
            path,
            yearly(""","expenseTax":{"personalUse":[{"kind":"real_estate","cost":"1.00","method":"FLAT"}]}"""),
            "corporate_use_method",
        )
        refused(path, yearly(""","interest":{"expense":"2.00","allExpense":"1.99"}"""), "corporate_value_invalid")
        refused(
            path,
            yearly(""","depreciation":{"accounting":"0","assets":[{"ref":"a","category":"II","taxValue":"1.00","months":13}]}"""),
            "corporate_value_invalid",
        )
        refused("advances/compute", """{"entityKind":"company","forecastProfit":"1.00","foundedYear":2027}""", "corporate_value_invalid")
        refused("withholding/compute", """{"payments":[]}""", "corporate_value_invalid")
        refused(
            "size/compute",
            """{"entityKind":"company","years":[{"year":2025,"assets":"1.00","netSales":"1.00","staff":1}]}""",
            "corporate_years_invalid",
        )
    }

    @Test
    fun `a pack without the files is 404 and no token is 401`() {
        get("/v1/XT/2026/corporate/layout").andExpect { status { isNotFound() } }
        mvc.get("/v1/BG/2026/corporate/layout").andExpect { status { isUnauthorized() } }
    }
}
