package bg.taxfiller.accounting

import bg.taxfiller.security.TestTokens
import org.junit.jupiter.api.Test
import org.springframework.beans.factory.annotation.Autowired
import org.springframework.boot.test.autoconfigure.web.servlet.AutoConfigureMockMvc
import org.springframework.boot.test.context.SpringBootTest
import org.springframework.context.annotation.Import
import org.springframework.test.context.DynamicPropertyRegistry
import org.springframework.test.context.DynamicPropertySource
import org.springframework.test.web.servlet.MockMvc
import org.springframework.test.web.servlet.get
import org.springframework.test.web.servlet.post
import org.springframework.test.web.servlet.put

/** `firm.accounting` at its registry default (off): every `/v1` route answers 404, health and `/version` still answer. */
@SpringBootTest(properties = [CONSUMERS_OFF, RELAY_OFF, RESEAL_OFF])
@AutoConfigureMockMvc
@Import(TestBeans::class)
class FlagOffTest {
    companion object {
        @JvmStatic
        @DynamicPropertySource
        fun database(registry: DynamicPropertyRegistry) = databaseProperties(registry)
    }

    @Autowired lateinit var mvc: MockMvc

    @Autowired lateinit var tokens: TestTokens

    @Test
    fun `with the flag off the service has no records`() {
        val partner = tokens.member(someone(), someone(), listOf("partner"))
        mvc.get("/v1/accounting-profiles") { header("Authorization", "Bearer $partner") }.andExpect {
            status { isNotFound() }
            jsonPath("$.code") { value("not_found") }
        }
        mvc.post("/v1/accounting-profiles") { header("Authorization", "Bearer $partner") }.andExpect { status { isNotFound() } }
        mvc.get("/v1/accounting-profiles/${someone()}") { header("Authorization", "Bearer $partner") }.andExpect { status { isNotFound() } }
        mvc.put("/v1/accounting-settings") { header("Authorization", "Bearer $partner") }.andExpect { status { isNotFound() } }
        mvc.get("/v1/vat/entries") { header("Authorization", "Bearer $partner") }.andExpect { status { isNotFound() } }
        mvc.get("/v1/payroll/runs") { header("Authorization", "Bearer $partner") }.andExpect { status { isNotFound() } }
        mvc.get("/v1/corporate/years") { header("Authorization", "Bearer $partner") }.andExpect { status { isNotFound() } }
        mvc.get("/version").andExpect { status { isOk() } }
        mvc.get("/actuator/health/liveness").andExpect { status { isOk() } }
    }
}
