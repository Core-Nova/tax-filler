package bg.taxfiller.audit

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

/** AX03: the API audit-service serves (springdoc, on the test classpath only) matches contracts/openapi/audit.yaml. */
@SpringBootTest(
    properties = ["taxfiller.audit.nats.enabled=false", "taxfiller.audit.jobs.enabled=false", "springdoc.default-flat-param-object=true"],
)
@Import(TestBeans::class)
class ServedContractTest {
    companion object {
        @JvmStatic
        @DynamicPropertySource
        fun database(registry: DynamicPropertyRegistry) = databaseProperties(registry)
    }

    @Autowired lateinit var openApi: OpenApiWebMvcResource

    @Test
    fun `the served API matches the contract file`() {
        val served = String(openApi.openapiJson(MockHttpServletRequest(), "/v3/api-docs", Locale.ENGLISH))
        val problems = ServedContract.problems(served, ServedContract.contractFile("audit"))
        withClue(problems.joinToString(System.lineSeparator())) { problems.shouldBeEmpty() }
    }
}
