package bg.taxfiller.billing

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
 * AX03: the API billing-service serves (springdoc, on the test classpath only) matches contracts/openapi/billing.yaml.
 * List parameters are bound into one object per list, so springdoc is told to list its fields as query parameters.
 * Every operation of the contract is served (nothing is left pending); the sandbox's development page (V31) is switched
 * on for it.
 */
@SpringBootTest(
    properties = [
        CONSUMERS_OFF, RELAY_OFF, SWEEP_OFF, BILLING_ON, WEBHOOK_SECRET_ON, "springdoc.default-flat-param-object=true",
        // V31: the sandbox's development checkout page is in the contract, so it is served here
        "taxfiller.billing.plans.payment-provider=sandbox", "taxfiller.billing.payments.sandbox-pages=true",
        "taxfiller.billing.payments.sandbox-auto-deliver=false",
    ],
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
        val problems = ServedContract.problems(served, ServedContract.contractFile("billing"))
        withClue(problems.joinToString(System.lineSeparator())) { problems.shouldBeEmpty() }
    }
}
