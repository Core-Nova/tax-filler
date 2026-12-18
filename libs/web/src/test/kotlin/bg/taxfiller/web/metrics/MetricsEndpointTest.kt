package bg.taxfiller.web.metrics

import bg.taxfiller.security.TestTokens
import bg.taxfiller.web.TestApp
import bg.taxfiller.web.TokenConfig
import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Assertions.assertFalse
import org.junit.jupiter.api.Assertions.assertTrue
import org.junit.jupiter.api.Test
import org.springframework.beans.factory.annotation.Autowired
import org.springframework.boot.test.autoconfigure.actuate.observability.AutoConfigureObservability
import org.springframework.boot.test.autoconfigure.web.servlet.AutoConfigureMockMvc
import org.springframework.boot.test.context.SpringBootTest
import org.springframework.context.annotation.Import
import org.springframework.test.web.servlet.MockMvc
import org.springframework.test.web.servlet.get
import org.springframework.web.bind.annotation.GetMapping
import org.springframework.web.bind.annotation.PathVariable
import org.springframework.web.bind.annotation.RestController

@RestController
class ThingController {
    @GetMapping("/open/things/{id}")
    fun thing(
        @PathVariable id: String,
    ) = mapOf("found" to id.isNotEmpty())
}

/** The `uri` values of the HTTP server series in a scrape. */
fun serverUris(scrape: String): Set<String> =
    Regex("""http_server_requests_seconds_count\{[^}]*uri="([^"]*)"""").findAll(scrape).map { it.groupValues[1] }.toSet()

/**
 * Y12: a service with this library serves `/actuator/prometheus` without a token in the Prometheus text format, with the
 * `service` tag, route templates as `uri` and the SLO buckets of `http.server.requests`. `public-paths` names neither
 * the scrape nor any actuator path, as in a service whose list predates the endpoint.
 */
@SpringBootTest(
    classes = [TestApp::class],
    properties = [
        "taxfiller.security.public-paths=/open/**",
        "spring.application.name=test-service",
        "taxfiller.web.api-prefix=",
    ],
)
@AutoConfigureObservability(tracing = false)
@AutoConfigureMockMvc
@Import(TokenConfig::class)
class MetricsEndpointTest {
    @Autowired lateinit var mvc: MockMvc

    @Autowired lateinit var tokens: TestTokens

    private val id = "5512031234"
    private val uuid = "8d6f2c1e-4b7a-4c39-9a51-3f0e2d7b6a10"
    private val email = "someone@example.com"

    private fun scrape(): String =
        mvc
            .get("/actuator/prometheus")
            .andExpect {
                status { isOk() }
                content { contentTypeCompatibleWith("text/plain") }
            }.andReturn()
            .response.contentAsString

    @Test
    fun `the scrape answers without a token with jvm and http metrics tagged with the service`() {
        mvc.get("/open/things/1").andExpect { status { isOk() } }
        val body = scrape()
        assertTrue(body.contains("# TYPE jvm_memory_used_bytes gauge"), "Prometheus text format with JVM metrics")
        assertTrue(Regex("""jvm_memory_used_bytes\{[^}]*service="test-service"""").containsMatchIn(body))
        assertTrue(Regex("""http_server_requests_seconds_count\{[^}]*service="test-service"""").containsMatchIn(body))
    }

    @Test
    fun `ids are recorded under the route template and unmatched paths under fixed words`() {
        for (value in listOf(id, uuid, email)) mvc.get("/open/things/$value").andExpect { status { isOk() } }
        mvc.get("/open/nothing/$id/$email").andExpect { status { isNotFound() } }
        mvc.get("/cases/$uuid").andExpect { status { isUnauthorized() } }
        val body = scrape()
        val uris = serverUris(body)
        assertTrue("/open/things/{id}" in uris, uris.toString())
        assertTrue("UNKNOWN" in uris, uris.toString())
        val allowed = setOf("/open/things/{id}", "/actuator/prometheus", "/actuator/health", "/**", "NOT_FOUND", "UNKNOWN")
        assertTrue(allowed.containsAll(uris), uris.toString())
        for (value in listOf(id, uuid, email)) assertFalse(body.contains(value), "no raw path value in the scrape")
    }

    @Test
    fun `http server requests have the small SLO bucket set, 1_5 s included`() {
        mvc.get("/open/things/1").andExpect { status { isOk() } }
        val le = Regex("""le="([^"]+)"""")
        val bounds =
            scrape()
                .lines()
                .filter { it.startsWith("http_server_requests_seconds_bucket{") && it.contains("uri=\"/open/things/{id}\"") }
                .mapNotNull { le.find(it)?.groupValues?.get(1) }
                .toSet()
        assertEquals(setOf("0.05", "0.1", "0.25", "0.5", "1.0", "1.5", "2.5", "5.0", "+Inf"), bounds)
    }

    @Test
    fun `only the scrape is added to the exposed endpoints`() {
        val token = tokens.user("u1")
        mvc.get("/actuator/health") { header("Authorization", "Bearer $token") }.andExpect { status { isOk() } }
        mvc.get("/actuator/env") { header("Authorization", "Bearer $token") }.andExpect { status { isNotFound() } }
        mvc.get("/actuator/beans") { header("Authorization", "Bearer $token") }.andExpect { status { isNotFound() } }
        mvc.get("/actuator/env").andExpect { status { isUnauthorized() } }
    }
}
