package bg.taxfiller.web

import bg.taxfiller.security.Scopes
import bg.taxfiller.security.TestTokens
import bg.taxfiller.security.TokenVerifier
import bg.taxfiller.security.authz.NoPermission
import bg.taxfiller.security.authz.ServiceCall
import org.junit.jupiter.api.Test
import org.springframework.beans.factory.annotation.Autowired
import org.springframework.boot.test.autoconfigure.web.servlet.AutoConfigureMockMvc
import org.springframework.boot.test.context.SpringBootTest
import org.springframework.boot.test.context.TestConfiguration
import org.springframework.context.annotation.Bean
import org.springframework.context.annotation.Import
import org.springframework.test.web.servlet.MockMvc
import org.springframework.test.web.servlet.get
import org.springframework.web.bind.annotation.GetMapping
import org.springframework.web.bind.annotation.RestController

@RestController
class ServiceCallController {
    @GetMapping("/internal/snapshot")
    @ServiceCall(scope = Scopes.FLAGS_READ)
    fun snapshot() = mapOf("ok" to true)

    @GetMapping("/rules/deadlines")
    @ServiceCall(scope = Scopes.DEADLINES_READ, people = true)
    fun deadlines() = mapOf("ok" to true)

    @GetMapping("/rules/questions")
    @NoPermission("rule pack data")
    fun questions() = mapOf("ok" to true)
}

@TestConfiguration
class ServiceCallTestConfig {
    @Bean
    fun testTokens() = TestTokens()

    @Bean
    fun tokenVerifier(tokens: TestTokens): TokenVerifier = tokens.verifier(serviceAudience = "test-service")
}

/** P06: the service-call rule as a service sees it, through the bearer filter and the interceptor. */
@SpringBootTest(
    classes = [TestApp::class],
    properties = ["spring.application.name=test-service", "taxfiller.web.api-prefix="],
)
@AutoConfigureMockMvc
@Import(ServiceCallTestConfig::class)
class ServiceCallTest {
    @Autowired lateinit var mvc: MockMvc

    @Autowired lateinit var tokens: TestTokens

    private fun get(
        path: String,
        token: String?,
    ) = mvc.get(path) { token?.let { header("Authorization", "Bearer $it") } }

    private fun client(
        scope: String,
        target: String = "test-service",
    ) = tokens.service("taxfiller-bff-service", setOf(scope), target)

    @Test
    fun `a client token for this service with the route's scope is answered`() {
        get("/internal/snapshot", client(Scopes.FLAGS_READ)).andExpect { status { isOk() } }
        get("/rules/deadlines", client(Scopes.DEADLINES_READ)).andExpect { status { isOk() } }
    }

    @Test
    fun `another scope, a person or no token is refused`() {
        get("/internal/snapshot", client(Scopes.DEADLINES_READ)).andExpect {
            status { isForbidden() }
            jsonPath("$.code") { value("service_scope_required") }
        }
        get("/internal/snapshot", tokens.user("u-1")).andExpect {
            status { isForbidden() }
            jsonPath("$.code") { value("service_token_required") }
        }
        get("/internal/snapshot", null).andExpect { status { isUnauthorized() } }
    }

    @Test
    fun `a client token fetched for another service never reaches a route`() {
        get("/internal/snapshot", client(Scopes.FLAGS_READ, target = "admin-service")).andExpect {
            status { isUnauthorized() }
            jsonPath("$.code") { value("invalid_token") }
        }
        // the people's audience is accepted by the verifier but is not this service's: no real client token carries it
        get("/internal/snapshot", client(Scopes.FLAGS_READ, target = "taxfiller-api")).andExpect {
            status { isForbidden() }
            jsonPath("$.code") { value("service_audience_mismatch") }
        }
    }

    @Test
    fun `people keep a route that admits them, and a client token is refused where no service call is declared`() {
        get("/rules/deadlines", tokens.user("u-1")).andExpect { status { isOk() } }
        get("/rules/questions", tokens.user("u-1")).andExpect { status { isOk() } }
        get("/rules/questions", client(Scopes.DEADLINES_READ)).andExpect {
            status { isForbidden() }
            jsonPath("$.code") { value("service_route_required") }
        }
    }
}
