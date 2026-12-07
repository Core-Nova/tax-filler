package bg.taxfiller.practice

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
 * AX03: the API practice-service serves (springdoc, on the test classpath only) matches contracts/openapi/practice.yaml.
 * List parameters are bound into one object per list, so springdoc is told to list its fields as query parameters.
 */
@SpringBootTest(properties = [CONSUMERS_OFF, RELAY_OFF, PRACTICE_ON, "springdoc.default-flat-param-object=true"])
@Import(TestBeans::class)
class ServedContractTest {
    companion object {
        @JvmStatic
        @DynamicPropertySource
        fun database(registry: DynamicPropertyRegistry) = databaseProperties(registry)

        /**
         * Records of the later slices of AX06 (B: services, engagements, proposals; C: powers of attorney, KEP register,
         * intake forms, portal access): in the contract, not built yet. Each slice removes its prefixes.
         */
        private val NOT_BUILT_YET =
            listOf("services", "engagements", "proposals", "poas", "keps", "intake-forms", "portal-access")
                .flatMap { path -> listOf("GET", "POST", "PATCH", "DELETE").map { "$it /v1/$path" } }
                .toSet()
    }

    @Autowired lateinit var openApi: OpenApiWebMvcResource

    @Test
    fun `the served API matches the contract file`() {
        val served = String(openApi.openapiJson(MockHttpServletRequest(), "/v3/api-docs", Locale.ENGLISH))
        java.io.File("build/served.json").writeText(served)
        val problems = ServedContract.problems(served, ServedContract.contractFile("practice"), NOT_BUILT_YET)
        withClue(problems.joinToString(System.lineSeparator())) { problems.shouldBeEmpty() }
    }
}
