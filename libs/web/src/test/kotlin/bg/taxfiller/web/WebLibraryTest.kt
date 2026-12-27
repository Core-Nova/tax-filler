package bg.taxfiller.web

import bg.taxfiller.security.Principal
import bg.taxfiller.security.TestTokens
import bg.taxfiller.security.TokenVerifier
import org.hamcrest.Matchers.matchesPattern
import org.hamcrest.Matchers.not
import org.junit.jupiter.api.Test
import org.springframework.beans.factory.annotation.Autowired
import org.springframework.boot.autoconfigure.SpringBootApplication
import org.springframework.boot.test.autoconfigure.web.servlet.AutoConfigureMockMvc
import org.springframework.boot.test.context.SpringBootTest
import org.springframework.boot.test.context.TestConfiguration
import org.springframework.context.annotation.Bean
import org.springframework.context.annotation.Import
import org.springframework.http.HttpStatus
import org.springframework.test.web.servlet.MockMvc
import org.springframework.test.web.servlet.get
import org.springframework.test.web.servlet.post
import org.springframework.web.bind.annotation.GetMapping
import org.springframework.web.bind.annotation.PostMapping
import org.springframework.web.bind.annotation.RequestBody
import org.springframework.web.bind.annotation.RequestParam
import org.springframework.web.bind.annotation.RestController
import java.time.Instant

@SpringBootApplication
class TestApp

@RestController
class TestController {
    @GetMapping("/me")
    fun me(principal: Principal) = mapOf("subject" to principal.subject, "actor" to principal.auditActor)

    @GetMapping("/open/ping")
    fun ping() = mapOf("ok" to true)

    @GetMapping("/missing")
    fun missing(): Nothing = throw NotFoundException("case_not_found")

    @GetMapping("/open/list", produces = ["application/json"])
    fun list(
        @RequestParam limit: Int,
    ) = mapOf("limit" to limit)

    @PostMapping("/open/list", consumes = ["application/json"])
    fun add(
        @RequestBody body: Map<String, Any>,
    ) = body

    @GetMapping("/boom")
    fun boom(): Nothing = throw IllegalStateException("database password is hunter2-internal")
}

@TestConfiguration
class TokenConfig {
    @Bean
    fun testTokens() = TestTokens()

    @Bean
    fun tokenVerifier(tokens: TestTokens): TokenVerifier = tokens.verifier()
}

@SpringBootTest(
    classes = [TestApp::class],
    properties = ["taxfiller.security.public-paths=/open/**", "taxfiller.web.api-prefix="],
)
@AutoConfigureMockMvc
@Import(TokenConfig::class)
class WebLibraryTest {
    @Autowired lateinit var mvc: MockMvc

    @Autowired lateinit var tokens: TestTokens

    @Test
    fun `a request without a token is refused with a problem body`() {
        mvc.get("/me").andExpect {
            status { isUnauthorized() }
            header { string("WWW-Authenticate", "Bearer") }
            content { contentTypeCompatibleWith("application/problem+json") }
            jsonPath("$.code") { value("unauthenticated") }
            jsonPath("$.requestId") { exists() }
        }
    }

    @Test
    fun `an invalid or expired token is refused`() {
        mvc.get("/me") { header("Authorization", "Bearer nonsense") }.andExpect {
            status { isUnauthorized() }
            jsonPath("$.code") { value("invalid_token") }
        }
        // test-quality: allow-clock the verifier checks expiry against the real time (TokenVerifier takes no clock)
        val expired = tokens.user("u1", expiresAt = Instant.now().minusSeconds(300))
        mvc.get("/me") { header("Authorization", "Bearer $expired") }.andExpect { status { isUnauthorized() } }
    }

    @Test
    fun `a valid token reaches the controller as a principal`() {
        mvc.get("/me") { header("Authorization", "Bearer ${tokens.user("user-42")}") }.andExpect {
            status { isOk() }
            jsonPath("$.subject") { value("user-42") }
            jsonPath("$.actor") { value("user-42") }
        }
    }

    @Test
    fun `a delegated token keeps subject and actor apart`() {
        val t = tokens.delegated("client-1", "accountant-7", setOf("case:read"), setOf(2026))
        mvc.get("/me") { header("Authorization", "Bearer $t") }.andExpect {
            jsonPath("$.subject") { value("client-1") }
            jsonPath("$.actor") { value("accountant-7") }
        }
    }

    @Test
    fun `public paths need no token`() {
        mvc.get("/open/ping").andExpect { status { isOk() } }
    }

    @Test
    fun `request id is generated, or echoed when safe, and replaced when unsafe`() {
        mvc.get("/open/ping").andExpect {
            header { string(RequestIdFilter.HEADER, matchesPattern("[0-9a-f-]{36}")) }
        }
        mvc.get("/open/ping") { header(RequestIdFilter.HEADER, "abc-12345678") }.andExpect {
            header { string(RequestIdFilter.HEADER, "abc-12345678") }
        }
        mvc.get("/open/ping") { header(RequestIdFilter.HEADER, "bad id\nwith newline") }.andExpect {
            header { string(RequestIdFilter.HEADER, matchesPattern("[0-9a-f-]{36}")) }
        }
    }

    @Test
    fun `problem exceptions map to their status and code`() {
        mvc.get("/missing") { header("Authorization", "Bearer ${tokens.user("u")}") }.andExpect {
            status { isNotFound() }
            jsonPath("$.code") { value("case_not_found") }
            jsonPath("$.status") { value(HttpStatus.NOT_FOUND.value()) }
        }
    }

    @Test
    fun `unexpected errors never leak internals`() {
        mvc.get("/boom") { header("Authorization", "Bearer ${tokens.user("u")}") }.andExpect {
            status { isInternalServerError() }
            jsonPath("$.code") { value("internal_error") }
            content { string(not(org.hamcrest.Matchers.containsString("hunter2"))) }
        }
    }

    @Test
    fun `a request the framework refuses is the caller's mistake, not an error of the service`() {
        mvc.get("/open/list?limit=x").andExpect {
            status { isBadRequest() }
            jsonPath("$.code") { value("validation_failed") }
            jsonPath("$.errors[0].field") { value("limit") }
        }
        mvc.get("/open/list").andExpect {
            status { isBadRequest() }
            jsonPath("$.code") { value("validation_failed") }
        }
        mvc.get("/open/list?limit=1") { header("Accept", "text/csv") }.andExpect {
            status { isNotAcceptable() }
            jsonPath("$.code") { value("not_acceptable") }
        }
        mvc.post("/open/list") { header("Content-Type", "text/plain") }.andExpect {
            status { isUnsupportedMediaType() }
            jsonPath("$.code") { value("unsupported_media_type") }
        }
    }

    @Test
    fun `unknown paths return a problem body, not a stack trace`() {
        mvc.get("/nope") { header("Authorization", "Bearer ${tokens.user("u")}") }.andExpect {
            status { isNotFound() }
            jsonPath("$.code") { value("not_found") }
        }
    }
}
