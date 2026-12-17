package bg.taxfiller.submission

import bg.taxfiller.testing.ServedContract
import io.kotest.assertions.withClue
import io.kotest.matchers.collections.shouldBeEmpty
import org.junit.jupiter.api.Test
import org.springdoc.webmvc.api.OpenApiWebMvcResource
import org.springframework.beans.factory.annotation.Autowired
import org.springframework.boot.test.context.SpringBootTest
import org.springframework.context.annotation.Import
import org.springframework.mock.web.MockHttpServletRequest
import org.springframework.test.context.DynamicPropertyRegistry
import org.springframework.test.context.DynamicPropertySource
import java.util.Locale

/** AX03: the API submission-service serves (springdoc, on the test classpath only) matches contracts/openapi/submission.yaml. */
@SpringBootTest
@Import(SubmissionTestBeans::class)
class ServedContractTest {
    companion object {
        @JvmStatic
        @DynamicPropertySource
        fun database(registry: DynamicPropertyRegistry) {
            registry.add("spring.datasource.url") { SubmissionTestDatabase.url }
            registry.add("spring.flyway.default-schema") { SubmissionTestDatabase.schema }
        }
    }

    /**
     * CY01: `country` and `jurisdiction` are in the contract first (optional, absent means BG); the service serves them
     * once cases are pinned (CY09). Only "in the contract but not served" is tolerated, for these two names.
     */
    private val contractFirst =
        listOf("`country` is in the contract but not served", "`jurisdiction` is in the contract but not served")

    @Autowired lateinit var openApi: OpenApiWebMvcResource

    @Test
    fun `the served API matches the contract file`() {
        val served = String(openApi.openapiJson(MockHttpServletRequest(), "/v3/api-docs", Locale.ENGLISH))
        val problems =
            ServedContract
                .problems(served, ServedContract.contractFile("submission"))
                .filterNot { problem -> contractFirst.any { problem.endsWith(it) } }
        withClue(problems.joinToString(System.lineSeparator())) { problems.shouldBeEmpty() }
    }
}
