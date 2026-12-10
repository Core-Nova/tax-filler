package bg.taxfiller.billing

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

/** `firm.billing` at its registry default (off): every `/v1` route answers 404, health and `/version` still answer. */
@SpringBootTest(properties = [CONSUMERS_OFF, RELAY_OFF, SWEEP_OFF, WEBHOOK_SECRET_ON])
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
        mvc.get("/v1/invoices") { header("Authorization", "Bearer $partner") }.andExpect {
            status { isNotFound() }
            jsonPath("$.code") { value("not_found") }
        }
        mvc.post("/v1/invoices") { header("Authorization", "Bearer $partner") }.andExpect { status { isNotFound() } }
        mvc.get("/v1/invoices/${someone()}") { header("Authorization", "Bearer $partner") }.andExpect { status { isNotFound() } }
        mvc
            .post(
                "/v1/invoices/${someone()}/transitions",
            ) { header("Authorization", "Bearer $partner") }
            .andExpect { status { isNotFound() } }
        mvc.get("/v1/extra-work") { header("Authorization", "Bearer $partner") }.andExpect { status { isNotFound() } }
        mvc.get("/version").andExpect { status { isOk() } }
        mvc.get("/actuator/health/liveness").andExpect { status { isOk() } }
    }
}
