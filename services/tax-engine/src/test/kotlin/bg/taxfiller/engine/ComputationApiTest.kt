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
class ComputationApiTest {
    @Autowired lateinit var mvc: MockMvc

    @Autowired lateinit var tokens: TestTokens

    private val employeeWithChild =
        """
        {"packVersion":"2026.6.0",
         "answers":{"S1":["employed"],"S2":"yes","E1":"1","S3":"yes","S4":"no","L1":"no","L2":"no",
                    "L3":"no","L4":"no","L5":"no","L6":"no","L7":"no","L8":"no","L9":"no","L10":"no"},
         "items":[{"id":"item-1","docType":"sb_45_1","source":"TYPED",
                   "fields":{"taxable_income":"18000.00","tax_withheld":"1800.00"}}],
         "details":{"children.count":"1"}}
        """.trimIndent()

    private fun call(
        path: String,
        body: String,
        token: Boolean = true,
    ) = mvc.post(path) {
        if (token) header("Authorization", "Bearer ${tokens.user("user-1")}")
        contentType = MediaType.APPLICATION_JSON
        content = body
    }

    @Test
    fun `calls without a token are refused`() {
        call("/v1/BG/2026/compute", employeeWithChild, token = false).andExpect { status { isUnauthorized() } }
        call("/v1/BG/2026/validate", employeeWithChild, token = false).andExpect { status { isUnauthorized() } }
        call("/v1/BG/2026/missing", employeeWithChild, token = false).andExpect { status { isUnauthorized() } }
    }

    @Test
    fun `compute returns the result with money as strings and the currency of the year`() {
        call("/v1/BG/2026/compute", employeeWithChild).andExpect {
            status { isOk() }
            jsonPath("$.taxYear") { value(2026) }
            jsonPath("$.currency") { value("EUR") }
            jsonPath("$.packVersion") { value("2026.6.0") }
            jsonPath("$.incomes[0].gross") { value("18000.00") }
            jsonPath("$.incomes[0].refs[0]") { value("item:item-1") }
            jsonPath("$.totalBase") { value("18000.00") }
            jsonPath("$.reliefs[0].key") { value("children") }
            jsonPath("$.reliefs[0].allowed") { value("3067.75") }
            jsonPath("$.taxableBase") { value("14932.25") }
            jsonPath("$.tax.rate") { value("10") }
            jsonPath("$.tax.due") { value("1493.23") }
            jsonPath("$.tax.result") { value("-306.77") }
            jsonPath("$.tax.discount.eligible") { value(false) }
            jsonPath("$.equalisation") { value(null) }
            jsonPath("$.steps[0].id") { value("income.inc-1") }
            jsonPath("$.steps[0].label.bg") { exists() }
            jsonPath("$.verify[0]") { exists() }
            jsonPath("$.issues") { isEmpty() }
        }
    }

    @Test
    fun `a year without a calculator is a clean 404 problem`() {
        listOf("compute", "validate", "missing").forEach {
            call("/v1/BG/1999/$it", employeeWithChild).andExpect {
                status { isNotFound() }
                jsonPath("$.code") { value("year_not_supported") }
            }
        }
    }

    @Test
    fun `validate returns only the issues`() {
        call("/v1/BG/2026/validate", """{"answers":{"S1":["abroad"],"S2":"yes"}}""").andExpect {
            status { isOk() }
            jsonPath("$.currency") { value("EUR") }
            jsonPath("$.issues[0].severity") { value("ERROR") }
            jsonPath("$.issues[0].code") { value("abroad_needs_accountant") }
            jsonPath("$.issues[0].text.bg") { exists() }
            jsonPath("$.incomes") { doesNotExist() }
        }
    }

    @Test
    fun `missing points each gap to a question, a document or a detail`() {
        val body =
            """
            {"answers":{"S1":["employed"],"S2":"yes","S7":["none"],"E1":"2","E4":"yes","E5":"no","S3":"yes","S4":"no","L1":"no"},
             "items":[{"id":"item-1","docType":"sb_45_1","fields":{"taxable_income":"9000.00","tax_withheld":"900.00"}}]}
            """.trimIndent()
        call("/v1/BG/2026/missing", body).andExpect {
            status { isOk() }
            jsonPath("$.missing[0].kind") { value("QUESTION") }
            jsonPath("$.missing[0].key") { value("L2") }
            jsonPath("$.missing[?(@.kind=='DOCUMENT' && @.key=='sb_45_1')]") { isNotEmpty() }
            // forms 2005 and 2006 are generated for the person to sign: nothing is uploaded for the children relief
            jsonPath("$.missing[?(@.kind=='DOCUMENT' && @.key=='parent_declaration')]") { isEmpty() }
            jsonPath("$.missing[?(@.kind=='DETAIL' && @.key=='children.count')]") { isNotEmpty() }
            jsonPath("$.missing[0].reason.bg") { exists() }
            jsonPath("$.missing[0].reason.en") { exists() }
        }
    }

    @Test
    fun `an empty case misses questions only, the first one first`() {
        call("/v1/BG/2026/missing", """{"answers":{}}""").andExpect {
            status { isOk() }
            jsonPath("$.missing[0].key") { value("S1") }
            jsonPath("$.missing[?(@.kind != 'QUESTION')]") { isEmpty() }
        }
    }

    @Test
    fun `an unreadable body is a 400`() {
        call("/v1/BG/2026/compute", "{not json").andExpect { status { isBadRequest() } }
    }

    @Test
    fun `an answer that no longer applies is ignored`() {
        // S3 is "no": the stored L1 answer must not produce a children relief
        val body =
            """
            {"answers":{"S1":["employed"],"S2":"yes","E1":"1","S3":"no","L1":"no","S4":"no"},
             "items":[{"id":"item-1","docType":"sb_45_1","fields":{"taxable_income":"1000.00","tax_withheld":"100.00"}}],
             "details":{"children.count":"3"}}
            """.trimIndent()
        call("/v1/BG/2026/compute", body).andExpect {
            status { isOk() }
            jsonPath("$.reliefs") { isEmpty() }
            jsonPath("$.tax.result") { value("0.00") }
        }
    }
}
