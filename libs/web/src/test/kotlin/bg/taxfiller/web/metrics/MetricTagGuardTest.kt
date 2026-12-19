package bg.taxfiller.web.metrics

import io.micrometer.core.instrument.Meter
import io.micrometer.core.instrument.Tag
import io.micrometer.core.instrument.simple.SimpleMeterRegistry
import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Assertions.assertFalse
import org.junit.jupiter.api.Assertions.assertNull
import org.junit.jupiter.api.Assertions.assertTrue
import org.junit.jupiter.api.Test
import org.springframework.boot.SpringApplication
import org.springframework.mock.env.MockEnvironment

class MetricTagGuardTest {
    private fun registered(
        name: String,
        tags: Map<String, String>,
    ): Meter.Id {
        val registry = SimpleMeterRegistry()
        registry.config().meterFilter(MetricTagGuard())
        registry.counter(name, tags.map { Tag.of(it.key, it.value) })
        return registry.meters.single().id
    }

    @Test
    fun `server uri keeps templates and words, collapses anything else`() {
        assertEquals("/v1/cases/{id}", UriTags.server("/v1/cases/{id}"))
        assertEquals("/v1/proposals/{p:[0-9a-f-]{36}}/sign", UriTags.server("/v1/proposals/{p:[0-9a-f-]{36}}/sign"))
        assertEquals("/v1/cases/{}/forms/{}", UriTags.server("/v1/cases/12345/forms/2001"))
        assertEquals("/.well-known/{}", UriTags.server("/.well-known/a1b2c3d4"))
        assertEquals("NOT_FOUND", UriTags.server("NOT_FOUND"))
        assertEquals("UNKNOWN", UriTags.server("someone@example.com"))
    }

    @Test
    fun `client uri is kept only for real templates`() {
        assertEquals("none", UriTags.client("/v1/users/someone@example.com"))
        assertEquals("none", UriTags.client("/v1/firms/acme"))
        assertEquals("/v1/users/{id}", UriTags.client("/v1/users/{id}?email={email}"))
        assertEquals("/v1/users/{id}/{}", UriTags.client("/v1/users/{id}/someone@example.com"))
    }

    @Test
    fun `http meters get guarded uri and method tags`() {
        val id = registered("http.server.requests", mapOf("uri" to "/v1/cases/5512031234", "method" to "propfind", "status" to "200"))
        assertEquals("/v1/cases/{}", id.getTag("uri"))
        assertEquals("OTHER", id.getTag("method"))
        assertEquals("200", id.getTag("status"))
        val client = registered("http.client.requests", mapOf("uri" to "/v1/cases/42/history", "method" to "get"))
        assertEquals("none", client.getTag("uri"))
        assertEquals("GET", client.getTag("method"))
    }

    @Test
    fun `personal looking values are redacted on any meter`() {
        val id =
            registered(
                "some.counter",
                mapOf(
                    "user" to "someone@example.com",
                    "case" to "8d6f2c1e-4b7a-4c39-9a51-3f0e2d7b6a10",
                    // test-quality: synthetic made-up EGN-shaped digits (1975-01-01) to prove the tag guard redacts them
                    "egn" to "7501010010",
                    "outcome" to "allowed",
                ),
            )
        assertEquals("redacted", id.getTag("user"))
        assertEquals("redacted", id.getTag("case"))
        assertEquals("redacted", id.getTag("egn"))
        assertEquals("allowed", id.getTag("outcome"))
        assertEquals("POST", registered("other.meter", mapOf("method" to "POST")).getTag("method"))
        assertFalse(PersonalValues.looksPersonal("HikariPool-1"))
        assertFalse(PersonalValues.looksPersonal("21.0.5+11-LTS"))
    }
}

class MetricsEnvironmentTest {
    private fun include(env: MockEnvironment): String? {
        MetricsEnvironment().postProcessEnvironment(env, SpringApplication())
        return env.getProperty(MetricsEnvironment.INCLUDE)
    }

    @Test
    fun `prometheus is added to the service's list and nothing else is`() {
        assertEquals("health,info,prometheus", include(MockEnvironment().withProperty(MetricsEnvironment.INCLUDE, "health,info")))
        assertEquals("health,prometheus", include(MockEnvironment()))
        assertEquals("*", include(MockEnvironment().withProperty(MetricsEnvironment.INCLUDE, "*")))
        val yamlList =
            MockEnvironment()
                .withProperty("${MetricsEnvironment.INCLUDE}[0]", "health")
                .withProperty("${MetricsEnvironment.INCLUDE}[1]", "info")
        assertEquals("health,info,prometheus", include(yamlList))
    }

    @Test
    fun `defaults name the service and the SLO buckets, and the service may override them`() {
        val env = MockEnvironment().withProperty("spring.application.name", "tax-engine")
        include(env)
        assertEquals("tax-engine", env.getProperty("management.metrics.tags.service"))
        assertEquals(MetricsEnvironment.SLO_BUCKETS, env.getProperty("management.metrics.distribution.slo.http.server.requests"))
        val own = MockEnvironment().withProperty("management.metrics.tags.service", "own")
        include(own)
        assertEquals("own", own.getProperty("management.metrics.tags.service"))
    }

    @Test
    fun `switched off, the environment is left alone`() {
        val env =
            MockEnvironment()
                .withProperty(MetricsEnvironment.ENABLED, "false")
                .withProperty(MetricsEnvironment.INCLUDE, "health,info")
        assertEquals("health,info", include(env))
        assertNull(env.getProperty("management.metrics.distribution.slo.http.server.requests"))
        assertTrue(env.propertySources.none { it.name.startsWith("taxfillerMetrics") })
    }
}
