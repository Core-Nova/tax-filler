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
 * Slice B's operations (payments, reminders, the portal, the webhook, settings) are in the contract but not built yet:
 * [pending] leaves them out, as `KOTLIN_PENDING` does in scripts/contract-permissions.mjs.
 */
@SpringBootTest(properties = [CONSUMERS_OFF, RELAY_OFF, BILLING_ON, "springdoc.default-flat-param-object=true"])
@Import(TestBeans::class)
class ServedContractTest {
    companion object {
        @JvmStatic
        @DynamicPropertySource
        fun database(registry: DynamicPropertyRegistry) = databaseProperties(registry)
    }

    @Autowired lateinit var openApi: OpenApiWebMvcResource

    private val pending =
        setOf(
            "POST /v1/invoices/{}/payments",
            "POST /v1/invoices/{}/remind",
            "GET /v1/payments",
            "GET /v1/portal/",
            "POST /v1/portal/",
            "POST /v1/webhooks/",
            "GET /v1/settings",
            "PUT /v1/settings",
        )

    @Test
    fun `the served API matches the contract file`() {
        val served = String(openApi.openapiJson(MockHttpServletRequest(), "/v3/api-docs", Locale.ENGLISH))
        val problems = ServedContract.problems(served, ServedContract.contractFile("billing"), pending)
        withClue(problems.joinToString(System.lineSeparator())) { problems.shouldBeEmpty() }
    }
}
