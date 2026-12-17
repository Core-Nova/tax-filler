package bg.taxfiller.engine

import bg.taxfiller.security.TestTokens
import org.junit.jupiter.api.Test
import org.springframework.beans.factory.annotation.Autowired
import org.springframework.boot.test.autoconfigure.web.servlet.AutoConfigureMockMvc
import org.springframework.boot.test.context.SpringBootTest
import org.springframework.context.annotation.Import
import org.springframework.http.MediaType
import org.springframework.test.web.servlet.MockMvc
import org.springframework.test.web.servlet.post

@SpringBootTest
@AutoConfigureMockMvc
@Import(EngineTokenConfig::class)
class EstimateApiTest {
    @Autowired lateinit var mvc: MockMvc

    @Autowired lateinit var tokens: TestTokens

    private fun estimate(
        body: String,
        token: Boolean = false,
    ) = mvc.post("/v1/estimate") {
        if (token) header("Authorization", "Bearer ${tokens.user("user-1")}")
        contentType = MediaType.APPLICATION_JSON
        content = body
    }

    private val employeeWithChild =
        """{"taxYear":2026,"employmentTaxable":"18000.00","employmentTaxWithheld":"1800.00","children":1}"""

    @Test
    fun `the estimate needs no token and returns money as strings`() {
        estimate(employeeWithChild).andExpect {
            status { isOk() }
            jsonPath("$.currency") { value("EUR") }
            jsonPath("$.result") { value("-306.77") }
            jsonPath("$.low") { value("-456.09") }
            jsonPath("$.high") { value("-157.45") }
            jsonPath("$.verify") { isNotEmpty() }
            jsonPath("$.verify[?(@=='estimate.band_percent')]") { isNotEmpty() }
        }
    }

    @Test
    fun `the band is a share of the tax due and the result sits inside it`() {
        // 30000 taxable, 3000 withheld: due 3000.00, result 0.00, band 10% of the due = 300.00
        estimate("""{"taxYear":2026,"employmentTaxable":"30000.00","employmentTaxWithheld":"3000.00"}""").andExpect {
            status { isOk() }
            jsonPath("$.result") { value("0.00") }
            jsonPath("$.low") { value("-300.00") }
            jsonPath("$.high") { value("300.00") }
        }
    }

    @Test
    fun `freelance, rent and other reliefs are computed by the same calculator`() {
        // freelance 10000 gross: 25% expenses, base 7500; rent 4000 gross: 10% expenses, base 3600; advance 100 paid
        estimate("""{"taxYear":2026,"freelanceGross":"10000","rentGross":"4000.00","rentTaxPaid":"100.00"}""").andExpect {
            status { isOk() }
            jsonPath("$.result") { value("1010.00") }
        }
        estimate("""{"taxYear":2026,"employmentTaxable":"20000","employmentTaxWithheld":"2000","otherReliefs":"500.00"}""").andExpect {
            status { isOk() }
            jsonPath("$.result") { value("-50.00") }
        }
    }

    @Test
    fun `no income at all is a zero result, not an error`() {
        estimate("""{"taxYear":2026}""").andExpect {
            status { isOk() }
            jsonPath("$.result") { value("0.00") }
            jsonPath("$.low") { value("0.00") }
            jsonPath("$.high") { value("0.00") }
        }
    }

    @Test
    fun `a year without a calculator is a 404 problem`() {
        estimate("""{"taxYear":1999,"employmentTaxable":"1000.00"}""").andExpect {
            status { isNotFound() }
            jsonPath("$.code") { value("year_not_supported") }
        }
    }

    @Test
    fun `a bad amount is a 400 that names the field and never the value`() {
        listOf("12,50", "-5", "1e3", "12.345", "abc", "").forEach { bad ->
            estimate("""{"taxYear":2026,"rentGross":"$bad"}""").andExpect {
                status { isBadRequest() }
                jsonPath("$.code") { value("invalid_amount") }
                jsonPath("$.detail") { value("rentGross") }
            }
        }
        estimate("""{"taxYear":2026,"children":-1}""").andExpect { status { isBadRequest() } }
        estimate("""{"taxYear":2026,"children":99}""").andExpect { status { isBadRequest() } }
        estimate("""{"employmentTaxable":"1.00"}""").andExpect {
            status { isBadRequest() }
            jsonPath("$.code") { value("tax_year_required") }
        }
    }

    @Test
    fun `a request with a bad token is still refused on the public path`() {
        mvc
            .post("/v1/estimate") {
                header("Authorization", "Bearer not-a-token")
                contentType = MediaType.APPLICATION_JSON
                content = employeeWithChild
            }.andExpect { status { isUnauthorized() } }
    }

    @Test
    fun `only the estimate is public and the other computation paths still need a token`() {
        listOf("compute", "validate", "missing", "interview/next").forEach {
            mvc
                .post("/v1/BG/2026/$it") {
                    contentType = MediaType.APPLICATION_JSON
                    content = """{"answers":{}}"""
                }.andExpect { status { isUnauthorized() } }
        }
        mvc
            .post("/v1/2026/estimate") {
                contentType = MediaType.APPLICATION_JSON
                content = employeeWithChild
            }.andExpect { status { isUnauthorized() } }
    }

    @Test
    fun `compute fills the form rows from the form model`() {
        val body =
            """
            {"answers":{"S1":["employed"],"S2":"yes","E1":"1","S3":"yes","S4":"no","L1":"no","L2":"no",
                        "L3":"no","L4":"no","L5":"no","L6":"no","L7":"no","L8":"no","L9":"no","L10":"no"},
             "items":[{"id":"item-1","docType":"sb_45_1","source":"TYPED",
                       "fields":{"taxable_income":"18000.00","tax_withheld":"1800.00"}}],
             "details":{"children.count":"1"}}
            """.trimIndent()
        mvc
            .post("/v1/BG/2026/compute") {
                header("Authorization", "Bearer ${tokens.user("user-1")}")
                contentType = MediaType.APPLICATION_JSON
                content = body
            }.andExpect {
                status { isOk() }
                jsonPath("$.formRows[?(@.code=='main.IV.taxable_base')].value") { value("14932.25") }
                jsonPath("$.formRows[?(@.code=='main.IV.to_refund')].value") { value("306.00") }
                jsonPath("$.formRows[?(@.code=='main.IV.tax_after_deductions')].value") { value("-306.77") }
                jsonPath("$.formRows[?(@.code=='main.IV.reliefs_total')].value") { value("3067.75") }
                jsonPath("$.formRows[?(@.code=='app1.employer[1].taxable_income')].refs[0]") { value("item:item-1") }
                jsonPath("$.formRows[?(@.code=='main.IV.tax_due')].label.en") { value("Tax on the total annual tax base") }
                jsonPath("$.appendices[0]") { value("1") }
                jsonPath("$.appendices[1]") { value("10") }
            }
    }
}
