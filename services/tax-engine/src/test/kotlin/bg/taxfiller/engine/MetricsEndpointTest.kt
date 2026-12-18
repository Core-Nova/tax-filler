package bg.taxfiller.engine

import org.junit.jupiter.api.Assertions.assertTrue
import org.junit.jupiter.api.Test
import org.springframework.beans.factory.annotation.Autowired
import org.springframework.boot.test.autoconfigure.actuate.observability.AutoConfigureObservability
import org.springframework.boot.test.autoconfigure.web.servlet.AutoConfigureMockMvc
import org.springframework.boot.test.context.SpringBootTest
import org.springframework.context.annotation.Import
import org.springframework.test.web.servlet.MockMvc
import org.springframework.test.web.servlet.get

/** Y12: `/actuator/prometheus` from libs/web, without a token although public-paths does not list it. */
@SpringBootTest
@AutoConfigureObservability(tracing = false)
@AutoConfigureMockMvc
@Import(EngineTokenConfig::class)
class MetricsEndpointTest {
    @Autowired lateinit var mvc: MockMvc

    @Test
    fun `the scrape answers without a token with the service tag and route templates`() {
        mvc.get("/version").andExpect { status { isOk() } }
        val body =
            mvc
                .get("/actuator/prometheus")
                .andExpect {
                    status { isOk() }
                    content { contentTypeCompatibleWith("text/plain") }
                }.andReturn()
                .response.contentAsString
        assertTrue(Regex("""jvm_memory_used_bytes\{[^}]*service="tax-engine"""").containsMatchIn(body))
        assertTrue(Regex("""http_server_requests_seconds_count\{[^}]*uri="/version"""").containsMatchIn(body))
        assertTrue(body.contains("le=\"1.5\""), "SLO buckets for the latency alert")
    }
}
