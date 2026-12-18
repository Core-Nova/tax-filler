package bg.taxfiller.billing

import bg.taxfiller.security.TestTokens
import org.junit.jupiter.api.Assertions.assertFalse
import org.junit.jupiter.api.Assertions.assertTrue
import org.junit.jupiter.api.Test
import org.springframework.beans.factory.annotation.Autowired
import org.springframework.boot.test.autoconfigure.actuate.observability.AutoConfigureObservability
import org.springframework.boot.test.autoconfigure.web.servlet.AutoConfigureMockMvc
import org.springframework.boot.test.context.SpringBootTest
import org.springframework.context.annotation.Import
import org.springframework.test.context.DynamicPropertyRegistry
import org.springframework.test.context.DynamicPropertySource
import org.springframework.test.web.servlet.MockMvc
import org.springframework.test.web.servlet.get

/** Y12: `/actuator/prometheus` from libs/web, without a token, tagged with the service, ids never in a tag. */
@SpringBootTest(properties = [CONSUMERS_OFF, RELAY_OFF, SWEEP_OFF])
@AutoConfigureObservability(tracing = false)
@AutoConfigureMockMvc
@Import(TestBeans::class)
class MetricsEndpointTest {
    companion object {
        @JvmStatic
        @DynamicPropertySource
        fun database(registry: DynamicPropertyRegistry) = databaseProperties(registry)
    }

    @Autowired lateinit var mvc: MockMvc

    @Autowired lateinit var tokens: TestTokens

    @Test
    fun `the scrape answers without a token and holds no record id`() {
        val invoice = someone()
        val partner = tokens.member(someone(), someone(), listOf("partner"))
        mvc.get("/v1/invoices/$invoice") { header("Authorization", "Bearer $partner") }
        mvc.get("/version").andExpect { status { isOk() } }
        val body =
            mvc
                .get("/actuator/prometheus")
                .andExpect {
                    status { isOk() }
                    content { contentTypeCompatibleWith("text/plain") }
                }.andReturn()
                .response.contentAsString
        assertTrue(Regex("""jvm_memory_used_bytes\{[^}]*service="billing-service"""").containsMatchIn(body))
        assertTrue(Regex("""http_server_requests_seconds_count\{[^}]*uri="/version"""").containsMatchIn(body))
        assertTrue(body.contains("le=\"1.5\""), "SLO buckets for the latency alert")
        assertFalse(body.contains(invoice), "no record id in any tag")
    }
}
