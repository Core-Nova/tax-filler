package bg.taxfiller.work

import bg.taxfiller.messaging.Event
import bg.taxfiller.messaging.PracticeEvents
import bg.taxfiller.messaging.ProposalSigned
import bg.taxfiller.messaging.SignedEngagement
import bg.taxfiller.security.TestTokens
import bg.taxfiller.work.event.PracticeEventsListener
import com.fasterxml.jackson.databind.ObjectMapper
import io.kotest.matchers.shouldBe
import org.junit.jupiter.api.Test
import org.springframework.beans.factory.annotation.Autowired
import org.springframework.boot.test.autoconfigure.web.servlet.AutoConfigureMockMvc
import org.springframework.boot.test.context.SpringBootTest
import org.springframework.context.annotation.Import
import org.springframework.jdbc.core.simple.JdbcClient
import org.springframework.test.context.DynamicPropertyRegistry
import org.springframework.test.context.DynamicPropertySource
import org.springframework.test.web.servlet.MockMvc
import org.springframework.test.web.servlet.get
import org.springframework.test.web.servlet.post
import org.springframework.test.web.servlet.put
import org.springframework.transaction.support.TransactionTemplate
import java.time.Instant
import java.util.UUID

/** `firm.work` at its registry default (off): every `/v1` route answers 404, health and `/version` still answer. */
@SpringBootTest(properties = [CONSUMERS_OFF, RELAY_OFF, SWEEP_OFF])
@AutoConfigureMockMvc
@Import(TestBeans::class)
class FlagOffTest {
    companion object {
        @JvmStatic
        @DynamicPropertySource
        fun database(registry: DynamicPropertyRegistry) = databaseProperties(registry)
    }

    @Autowired lateinit var mvc: MockMvc

    @Autowired lateinit var tokens: TestTokens

    @Autowired lateinit var practice: PracticeEventsListener

    @Autowired lateinit var json: ObjectMapper

    @Autowired lateinit var jdbc: JdbcClient

    @Autowired lateinit var tx: TransactionTemplate

    @Test
    fun `with the flag off the service has no records`() {
        val partner = tokens.member(someone(), someone(), listOf("partner"))
        mvc.get("/v1/jobs") { header("Authorization", "Bearer $partner") }.andExpect {
            status { isNotFound() }
            jsonPath("$.code") { value("not_found") }
        }
        mvc.post("/v1/jobs") { header("Authorization", "Bearer $partner") }.andExpect { status { isNotFound() } }
        mvc.get("/v1/tasks/${someone()}") { header("Authorization", "Bearer $partner") }.andExpect { status { isNotFound() } }
        mvc.put("/v1/checklists/${someone()}") { header("Authorization", "Bearer $partner") }.andExpect { status { isNotFound() } }
        mvc.post("/v1/tasks/bulk") { header("Authorization", "Bearer $partner") }.andExpect { status { isNotFound() } }
        mvc.get("/version").andExpect { status { isOk() } }
        mvc.get("/actuator/health/liveness").andExpect { status { isOk() } }
    }

    @Test
    fun `with the flag off a signed proposal makes no job`() {
        val firm = UUID.randomUUID()
        val signed =
            ProposalSigned(
                UUID.randomUUID(),
                Instant.now(),
                firm,
                null,
                UUID.randomUUID(),
                UUID.randomUUID(),
                listOf(SignedEngagement(UUID.randomUUID(), UUID.randomUUID(), "vat", "2026-12")),
            )
        practice.onProposalSigned(Event(PracticeEvents.PROPOSAL_SIGNED, json.writeValueAsBytes(signed), signed.eventId.toString(), 1))
        val jobs =
            tx.execute {
                jdbc
                    .sql("select set_config('app.firm_id', ?, true)")
                    .param(firm.toString())
                    .query(String::class.java)
                    .single()
                jdbc.sql("select count(*) from job").query(Int::class.java).single()
            }
        jobs shouldBe 0
    }
}
