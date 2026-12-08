package bg.taxfiller.work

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
 * AX03: the API work-service serves (springdoc, on the test classpath only) matches contracts/openapi/work.yaml.
 * List parameters are bound into one object per list, so springdoc is told to list its fields as query parameters.
 */
@SpringBootTest(properties = [CONSUMERS_OFF, RELAY_OFF, WORK_ON, "springdoc.default-flat-param-object=true"])
@Import(TestBeans::class)
class ServedContractTest {
    companion object {
        @JvmStatic
        @DynamicPropertySource
        fun database(registry: DynamicPropertyRegistry) = databaseProperties(registry)

        /**
         * Records of the later slices of AX07 (B: document requests, NRA letters, meetings, slots, approvals; C: deadlines,
         * time entries, timesheets, capacity, automations): in the contract, not built yet. Each slice removes its prefixes.
         */
        private val NOT_BUILT_YET =
            listOf(
                "deadlines",
                "requests",
                "meetings",
                "slots",
                "nra-letters",
                "approvals",
                "time-entries",
                "timesheets",
                "capacity",
                "automations",
            ).flatMap { path -> listOf("GET", "POST", "PUT", "PATCH", "DELETE").map { "$it /v1/$path" } }
                .toSet()
    }

    @Autowired lateinit var openApi: OpenApiWebMvcResource

    @Test
    fun `the served API matches the contract file`() {
        val served = String(openApi.openapiJson(MockHttpServletRequest(), "/v3/api-docs", Locale.ENGLISH))
        val problems = ServedContract.problems(served, ServedContract.contractFile("work"), NOT_BUILT_YET)
        withClue(problems.joinToString(System.lineSeparator())) { problems.shouldBeEmpty() }
    }
}
