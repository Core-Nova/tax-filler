package bg.taxfiller.identity

import org.junit.jupiter.api.Assertions.assertFalse
import org.junit.jupiter.api.Assertions.assertNull
import org.junit.jupiter.api.Assertions.assertTrue
import org.junit.jupiter.api.Test
import org.springframework.boot.test.autoconfigure.actuate.observability.AutoConfigureObservability
import org.springframework.http.HttpHeaders
import org.springframework.security.test.web.servlet.request.SecurityMockMvcRequestPostProcessors.csrf
import org.springframework.test.web.servlet.delete
import org.springframework.test.web.servlet.get
import org.springframework.test.web.servlet.post
import java.util.UUID

/**
 * Y12: identity's own security chain lets Prometheus read `/actuator/prometheus` (libs/web) without credentials, GET
 * only, without a session; nothing an account is known by reaches the scrape; every other actuator path stays closed.
 */
@AutoConfigureObservability(tracing = false)
class MetricsScrapeTest : IdentityTestBase() {
    private fun scrape(): String {
        val result =
            mvc
                .get("/actuator/prometheus")
                .andExpect {
                    status { isOk() }
                    content { contentTypeCompatibleWith("text/plain") }
                }.andReturn()
        assertNull(result.request.getSession(false), "the scrape opens no session")
        assertNull(result.response.getHeader(HttpHeaders.SET_COOKIE), "the scrape sets no cookie")
        return result.response.contentAsString
    }

    /** A failed and a successful sign-in, a token request and requests whose paths hold ids; returns what must stay out. */
    private fun traffic(): List<String> {
        val (userId, email) = createUser()
        mvc.post("/login") {
            with(csrf())
            param("username", email)
            param("password", "wrong $PASSWORD")
        }
        val token = bffTokens(email)["access_token"].asText()
        val uuid = UUID.randomUUID().toString()
        mvc.get("/v1/legal/$uuid")
        mvc.get("/v1/users/$userId/erasure") { header("Authorization", "Bearer $token") }
        mvc.delete("/v1/users/me/sessions/$uuid") { header("Authorization", "Bearer $token") }
        mvc.get("/v1/nothing/$uuid/$email") { header("Authorization", "Bearer $token") }
        mvc.get("/v1/users/$uuid/erasure")
        return listOf(email, email.substringBefore('@'), uuid, userId.toString())
    }

    @Test
    fun `the scrape answers without credentials and carries no address, local part, uuid or user id`() {
        val secrets = traffic()
        val body = scrape()
        for (value in secrets) assertFalse(body.contains(value, ignoreCase = true), "a personal value or id in the scrape")
        // Spring Security's own observations saw both sign-ins; their tags name classes, never the account
        assertTrue(body.contains("authentication_failure_type=\"BadCredentialsException\""), "the failed sign-in is counted")
        assertTrue(body.contains("authentication_result_type=\"UsernamePasswordAuthenticationToken\""), "the sign-in is counted")
        assertTrue(Regex("""jvm_memory_used_bytes\{[^}]*service="identity-service"""").containsMatchIn(body))
        assertTrue(Regex("""http_server_requests_seconds_count\{[^}]*service="identity-service"""").containsMatchIn(body))
        val uris =
            Regex("""http_server_requests_seconds_count\{[^}]*uri="([^"]*)"""")
                .findAll(body)
                .map { it.groupValues[1] }
                .toSet()
        assertTrue("/v1/legal/{document}" in uris, uris.toString())
        assertTrue("/v1/users/{id}/erasure" in uris, uris.toString())
        assertTrue(uris.all { it in FIXED_URIS || (it.startsWith("/") && !it.contains('@')) }, uris.toString())
    }

    @Test
    fun `only GET of the exact path is open`() {
        val scrapeBody = "# TYPE jvm_memory_used_bytes"
        for (path in listOf("/actuator/prometheus/", "/actuator/prometheus.txt", "/actuator/prometheusx")) {
            val body =
                mvc
                    .get(path)
                    .andReturn()
                    .response.contentAsString
            assertFalse(body.contains(scrapeBody), path)
        }
        val post = mvc.post("/actuator/prometheus").andReturn().response
        assertTrue(post.status in CLOSED, "POST answers ${post.status}")
        assertFalse(post.contentAsString.contains(scrapeBody))
    }

    @Test
    fun `other actuator endpoints stay closed without credentials and unexposed with them`() {
        val token = bffTokens(createUser().second)["access_token"].asText()
        for (endpoint in listOf("env", "beans", "heapdump", "loggers", "metrics", "configprops", "mappings", "threaddump")) {
            mvc.get("/actuator/$endpoint").andExpect { status { isUnauthorized() } }
            mvc.get("/actuator/$endpoint") { header("Authorization", "Bearer $token") }.andExpect { status { isNotFound() } }
        }
    }

    private companion object {
        val FIXED_URIS = setOf("NOT_FOUND", "UNKNOWN", "REDIRECTION", "root", "none")
        val CLOSED = setOf(401, 403, 404, 405)
    }
}
