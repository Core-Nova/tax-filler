package bg.taxfiller.compliance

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

/**
 * AX03: the API compliance-service serves (springdoc, on the test classpath only) matches contracts/openapi/compliance.yaml.
 * List parameters are bound into one object per list, so springdoc is told to list its fields as query parameters.
 */
@SpringBootTest(properties = [CONSUMERS_OFF, RELAY_OFF, COMPLIANCE_ON, "springdoc.default-flat-param-object=true"])
@Import(TestBeans::class)
class ServedContractTest {
    companion object {
        @JvmStatic
        @DynamicPropertySource
        fun database(registry: DynamicPropertyRegistry) = databaseProperties(registry)

        /**
         * The training log comes with slice B of AX09: in the contract, not built. Each prefix ends in `:` or `/`, so
         * it never hides another path.
         */
        private val NOT_BUILT_YET =
            listOf("GET", "POST", "DELETE").flatMap { listOf("$it /v1/training-log:", "$it /v1/training-log/") }.toSet()
    }

    @Autowired lateinit var openApi: OpenApiWebMvcResource

    @Test
    fun `the served API matches the contract file`() {
        val served = String(openApi.openapiJson(MockHttpServletRequest(), "/v3/api-docs", Locale.ENGLISH))
        val problems = ServedContract.problems(served, ServedContract.contractFile("compliance"), NOT_BUILT_YET)
        withClue(problems.joinToString(System.lineSeparator())) { problems.shouldBeEmpty() }
    }
}
