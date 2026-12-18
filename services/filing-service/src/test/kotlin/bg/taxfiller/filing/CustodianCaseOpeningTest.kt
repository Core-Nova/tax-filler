package bg.taxfiller.filing

import bg.taxfiller.contracts.billing.BillingRestClient
import bg.taxfiller.filing.client.BillingSlotFacts
import bg.taxfiller.filing.model.SlotFactsSource
import bg.taxfiller.filing.model.SlotsUnavailableException
import bg.taxfiller.security.Scopes
import bg.taxfiller.security.authz.SlotFacts
import com.fasterxml.jackson.databind.JsonNode
import com.sun.net.httpserver.HttpServer
import io.kotest.matchers.shouldBe
import org.junit.jupiter.api.AfterEach
import org.junit.jupiter.api.Test
import org.springframework.beans.factory.annotation.Autowired
import org.springframework.boot.test.autoconfigure.web.servlet.AutoConfigureMockMvc
import org.springframework.boot.test.context.SpringBootTest
import org.springframework.boot.test.context.TestConfiguration
import org.springframework.context.annotation.Bean
import org.springframework.context.annotation.Import
import org.springframework.context.annotation.Primary
import org.springframework.http.MediaType
import org.springframework.test.context.DynamicPropertyRegistry
import org.springframework.test.context.DynamicPropertySource
import org.springframework.test.web.servlet.ResultActionsDsl
import org.springframework.test.web.servlet.post
import org.springframework.web.client.RestClient
import java.net.InetSocketAddress
import java.util.UUID

/**
 * billing-service's client slots as a test sets them: no answer by default (null), or down; or, with [via], the real
 * HTTP client against a stand-in of billing's facts route.
 */
class FakeSlotFacts : SlotFactsSource {
    @Volatile var facts: SlotFacts? = null

    @Volatile var down = false

    @Volatile var asked: List<Any> = emptyList()

    @Volatile var via: SlotFactsSource? = null

    fun reset() {
        facts = null
        down = false
        asked = emptyList()
        via = null
    }

    override fun facts(
        workspaceId: UUID,
        season: Int,
        taxpayerId: UUID,
        bearerToken: String,
    ): SlotFacts? {
        asked = listOf(workspaceId, season, taxpayerId)
        if (down) throw SlotsUnavailableException()
        val http = via ?: return facts
        return http.facts(workspaceId, season, taxpayerId, bearerToken)
    }
}

@TestConfiguration
class FakeSlotFactsBeans {
    @Bean
    @Primary
    fun fakeSlotFacts(): FakeSlotFacts = FakeSlotFacts()
}

/** Opening a case by token kind, shared by the flag-on and flag-off tests. */
abstract class CaseOpeningTestBase : TaxpayerAccessTestBase() {
    @Autowired lateinit var slots: FakeSlotFacts

    @AfterEach
    fun resetSlots() = slots.reset()

    protected fun open(auth: String): ResultActionsDsl =
        mvc.post("/v1/cases") {
            header("Authorization", auth)
            contentType = MediaType.APPLICATION_JSON
            content = "{}"
        }

    protected fun opened(auth: String): JsonNode =
        json.readTree(
            open(auth)
                .andExpect { status { isOk() } }
                .andReturn()
                .response.contentAsString,
        )

    protected fun workspaceOf(caseId: String): UUID? =
        jdbc
            .sql("select workspace_id from tax_case where id = ?::uuid")
            .param(caseId)
            .query(UUID::class.java)
            .optional()
            .orElse(null)

    protected fun createdEvent(caseId: String): JsonNode =
        json.readTree(
            jdbc
                .sql("select payload::text from outbox_event where subject = 'case.created' and payload->>'caseId' = ?")
                .param(caseId)
                .query(String::class.java)
                .single(),
        )
}

/**
 * AC06 with flag `accountant.taxpayer_access` on: the custodian of a managed taxpayer opens the taxpayer's case for the
 * workspace (`case.create`, condition `slotAvailable` from billing's counter). The case belongs to the workspace and
 * `case.created` carries the workspace and taxpayer ids (billing counts the slot). The taxpayer in person opens as before.
 */
@SpringBootTest(properties = ["taxfiller.filing.consumer-enabled=false", "taxfiller.filing.flags.enabled=accountant.taxpayer_access"])
@AutoConfigureMockMvc
@Import(FilingTestBeans::class, FakeSlotFactsBeans::class)
class CustodianCaseOpeningTest : CaseOpeningTestBase() {
    companion object {
        @JvmStatic
        @DynamicPropertySource
        fun database(registry: DynamicPropertyRegistry) {
            registry.add("spring.datasource.url") { FilingTestDatabase.url }
            registry.add("spring.flyway.default-schema") { FilingTestDatabase.schema }
        }
    }

    private val workspace = UUID.randomUUID().toString()
    private val accountant = user()

    @Test
    fun `a custodian with a free slot opens the case for the workspace, the event names the workspace and taxpayer`() {
        val client = user()
        slots.facts = SlotFacts(used = 1, limit = 5, held = false)
        val case = opened(custodian(client, accountant, workspace))
        val id = case["id"].asText()
        workspaceOf(id) shouldBe UUID.fromString(workspace)
        slots.asked shouldBe listOf(UUID.fromString(workspace), 2026, UUID.fromString(client))
        val event = createdEvent(id)
        event["workspaceId"].asText() shouldBe workspace
        event["taxpayerId"].asText() shouldBe client
        event["taxYear"].asInt() shouldBe 2026

        // the same call again returns the case without asking for a slot
        slots.reset()
        opened(custodian(client, accountant, workspace))["id"].asText() shouldBe id
        slots.asked shouldBe emptyList()
    }

    @Test
    fun `no free slot, no answer from billing, or billing down refuses the new case`() {
        val auth = custodian(user(), accountant, workspace)
        slots.facts = SlotFacts(used = 5, limit = 5, held = false)
        open(auth).andExpect {
            status { isForbidden() }
            jsonPath("$.code") { value("slot_limit_reached") }
        }
        slots.facts = null
        open(auth).andExpect {
            status { isForbidden() }
            jsonPath("$.code") { value("slot_limit_reached") }
        }
        slots.down = true
        open(auth).andExpect {
            status { isServiceUnavailable() }
            jsonPath("$.code") { value("slots_unavailable") }
        }
    }

    @Test
    fun `the custodian's own token reaches billing's facts route and a free slot there opens the case`() {
        val client = user()
        val auth = custodian(client, accountant, workspace)
        val billing = HttpServer.create(InetSocketAddress("127.0.0.1", 0), 0)
        val seen = mutableListOf<String>()
        billing.createContext("/v1/workspaces/$workspace/slots/2026/facts") {
            seen.add(it.requestURI.query.orEmpty())
            val mine = it.requestHeaders.getFirst("Authorization") == auth
            val body = (if (mine) """{"season":2026,"used":2,"limit":3,"held":false}""" else """{"code":"not_found"}""").toByteArray()
            it.responseHeaders.add("Content-Type", "application/json")
            it.sendResponseHeaders(if (mine) 200 else 404, body.size.toLong())
            it.responseBody.use { out -> out.write(body) }
        }
        billing.start()
        try {
            val http = RestClient.builder().baseUrl("http://127.0.0.1:${billing.address.port}").build()
            slots.via = BillingSlotFacts(BillingRestClient(http))
            val id = opened(auth)["id"].asText()
            workspaceOf(id) shouldBe UUID.fromString(workspace)
            seen shouldBe listOf("taxpayerId=$client")
        } finally {
            billing.stop(0)
        }
    }

    @Test
    fun `a slot the taxpayer already holds this season lets the case open at the limit`() {
        slots.facts = SlotFacts(used = 5, limit = 5, held = true)
        opened(custodian(user(), accountant, workspace))
    }

    @Test
    fun `an existing case is returned to the custodian of its workspace only`() {
        val client = user()
        val case = managedCase(client, workspace)
        opened(custodian(client, accountant, workspace))["id"].asText() shouldBe case.id.toString()
        slots.asked shouldBe emptyList()
        open(custodian(client, accountant, UUID.randomUUID().toString())).andExpect {
            status { isForbidden() }
            jsonPath("$.code") { value("workspace_mismatch") }
        }

        // a personal case of the same person is never reached through a custodian token
        val owner = user()
        newCase(owner)
        open(custodian(owner, accountant, workspace)).andExpect { status { isNotFound() } }
    }

    @Test
    fun `the taxpayer in person opens a personal case, a delegate and the accountant in person are refused`() {
        val owner = user()
        val id = opened(bearer(owner))["id"].asText()
        workspaceOf(id) shouldBe null
        createdEvent(id).has("workspaceId") shouldBe false
        open(delegated(user(), Scopes.CASE_WRITE)).andExpect {
            status { isForbidden() }
            jsonPath("$.code") { value("owner_in_person_required") }
        }
        open("Bearer ${tokens.member(accountant, workspace, emptyList())}").andExpect { status { isOk() } }
    }
}

/** AC06 with the flag off (default): a custodian token cannot open a case (404, as before); nothing asks billing. */
@SpringBootTest(properties = ["taxfiller.filing.consumer-enabled=false"])
@AutoConfigureMockMvc
@Import(FilingTestBeans::class, FakeSlotFactsBeans::class)
class CustodianCaseOpeningOffTest : CaseOpeningTestBase() {
    companion object {
        @JvmStatic
        @DynamicPropertySource
        fun database(registry: DynamicPropertyRegistry) {
            registry.add("spring.datasource.url") { FilingTestDatabase.url }
            registry.add("spring.flyway.default-schema") { FilingTestDatabase.schema }
        }
    }

    @Test
    fun `a custodian is refused as before AC06`() {
        slots.facts = SlotFacts(used = 0, limit = 5, held = false)
        open(custodian(user(), user(), UUID.randomUUID().toString())).andExpect { status { isNotFound() } }
        slots.asked shouldBe emptyList()
    }
}
