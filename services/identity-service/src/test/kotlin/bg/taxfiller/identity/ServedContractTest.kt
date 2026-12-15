package bg.taxfiller.identity

import bg.taxfiller.testing.ServedContract
import io.kotest.assertions.withClue
import io.kotest.matchers.collections.shouldBeEmpty
import org.junit.jupiter.api.Test
import org.springdoc.core.utils.SpringDocUtils
import org.springdoc.webmvc.api.OpenApiWebMvcResource
import org.springframework.beans.factory.annotation.Autowired
import org.springframework.boot.test.context.SpringBootTest
import org.springframework.context.annotation.Import
import org.springframework.mock.web.MockHttpServletRequest
import org.springframework.security.web.csrf.CsrfToken
import org.springframework.test.context.DynamicPropertyRegistry
import org.springframework.test.context.DynamicPropertySource
import java.util.Locale

/** AX03: the API identity-service serves (springdoc, on the test classpath only) matches contracts/openapi/identity.yaml. */
@SpringBootTest
@Import(TestBeans::class)
class ServedContractTest {
    companion object {
        @JvmStatic
        @DynamicPropertySource
        fun database(registry: DynamicPropertyRegistry) {
            registry.add("spring.datasource.url") { TestDatabase.url }
            registry.add("spring.flyway.default-schema") { TestDatabase.schema }
        }

        init {
            // Spring Security fills in the CSRF token of the sign-in pages; it is not a query parameter.
            SpringDocUtils.getConfig().addRequestWrapperToIgnore(CsrfToken::class.java)
        }

        /**
         * What springdoc cannot see: the endpoints of Spring Authorization Server and the password sign-in are
         * filters, not controllers; the code forms read their fields with `@RequestParam`, which springdoc lists
         * as query parameters while the contract (correctly) has a form body.
         */
        private val IGNORE =
            setOf(
                "GET /.well-known/openid-configuration",
                "GET /oauth2/authorize",
                "GET /oauth2/jwks",
                "GET /userinfo",
                "POST /oauth2/introspect",
                "POST /oauth2/revoke",
                "POST /oauth2/token",
                "POST /login:",
                "POST /login/otp",
                // sign in with Google (GS04): Spring Security's oauth2Login filters; the two forms post a body
                "GET /oauth2/authorization/google",
                "GET /login/oauth2/code/google",
                "POST /login/google/terms:",
                "POST /login/google/terms query",
                "POST /login/google/link",
                // the re-authentication before deleting an account without a password: a form post like the link
                "POST /login/google/confirm",
            )
    }

    @Autowired lateinit var openApi: OpenApiWebMvcResource

    @Test
    fun `the served API matches the contract file`() {
        val served = String(openApi.openapiJson(MockHttpServletRequest(), "/v3/api-docs", Locale.ENGLISH))
        val problems = ServedContract.problems(served, ServedContract.contractFile("identity"), IGNORE)
        withClue(problems.joinToString(System.lineSeparator())) { problems.shouldBeEmpty() }
    }
}
