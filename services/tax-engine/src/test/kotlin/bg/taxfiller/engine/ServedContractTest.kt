package bg.taxfiller.engine

import bg.taxfiller.testing.ServedContract
import io.kotest.assertions.withClue
import io.kotest.matchers.collections.shouldBeEmpty
import org.junit.jupiter.api.Test
import org.springdoc.webmvc.api.OpenApiWebMvcResource
import org.springframework.beans.factory.annotation.Autowired
import org.springframework.boot.test.context.SpringBootTest
import org.springframework.context.annotation.Import
import org.springframework.mock.web.MockHttpServletRequest
import java.util.Locale

/** AX03: the API tax-engine serves (springdoc, on the test classpath only) matches contracts/openapi/tax-engine.yaml. */
@SpringBootTest
@Import(EngineTokenConfig::class)
class ServedContractTest {
    /** springdoc does not apply `@JsonUnwrapped` (RulePackResponse inlines the pack), so it sees only `packChecksum`. */
    private val ignore = setOf("GET /v1/{}/questions response", "GET /v1/{}/{}/questions response")

    @Autowired lateinit var openApi: OpenApiWebMvcResource

    @Test
    fun `the served API matches the contract file`() {
        val served = String(openApi.openapiJson(MockHttpServletRequest(), "/v3/api-docs", Locale.ENGLISH))
        val problems = ServedContract.problems(served, ServedContract.contractFile("tax-engine"), ignore)
        withClue(problems.joinToString(System.lineSeparator())) { problems.shouldBeEmpty() }
    }
}
