package bg.taxfiller.conversation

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
 * AX03: the API conversation-service serves (springdoc, on the test classpath only) matches contracts/openapi/conversation.yaml.
 * List parameters are bound into one object per list, so springdoc is told to list its fields as query parameters.
 */
@SpringBootTest(properties = [CONSUMERS_OFF, RELAY_OFF, CONVERSATION_ON, SWEEP_OFF, "springdoc.default-flat-param-object=true"])
@Import(TestBeans::class)
class ServedContractTest {
    companion object {
        @JvmStatic
        @DynamicPropertySource
        fun database(registry: DynamicPropertyRegistry) = databaseProperties(registry)

        /**
         * Records of the later slices of AX08 (B: threads, messages, comments; C: firm e-mail, templates) and the
         * triage item's `to-task` (it needs a work-service command that is not built yet): in the contract, not built.
         * Each slice removes its prefixes (each ends in `:` or `/`, so `mail` never hides `mailboxes`).
         */
        private val NOT_BUILT_YET =
            listOf("threads", "messages", "mail", "templates", "comments")
                .flatMap { path -> listOf("GET", "POST", "PUT", "PATCH", "DELETE").flatMap { listOf("$it /v1/$path:", "$it /v1/$path/") } }
                .toSet() + "POST /v1/triage-items/{}/to-task"
    }

    @Autowired lateinit var openApi: OpenApiWebMvcResource

    @Test
    fun `the served API matches the contract file`() {
        val served = String(openApi.openapiJson(MockHttpServletRequest(), "/v3/api-docs", Locale.ENGLISH))
        val problems = ServedContract.problems(served, ServedContract.contractFile("conversation"), NOT_BUILT_YET)
        withClue(problems.joinToString(System.lineSeparator())) { problems.shouldBeEmpty() }
    }
}
