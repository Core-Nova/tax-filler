package bg.taxfiller.conversation

import bg.taxfiller.conversation.crypto.HmacInboundSignature
import bg.taxfiller.conversation.service.MailboxService
import bg.taxfiller.security.TestTokens
import io.kotest.matchers.shouldBe
import org.junit.jupiter.api.Test
import org.springframework.beans.factory.annotation.Autowired
import org.springframework.boot.test.autoconfigure.web.servlet.AutoConfigureMockMvc
import org.springframework.boot.test.context.SpringBootTest
import org.springframework.context.annotation.Import
import org.springframework.http.MediaType
import org.springframework.jdbc.core.simple.JdbcClient
import org.springframework.test.context.DynamicPropertyRegistry
import org.springframework.test.context.DynamicPropertySource
import org.springframework.test.web.servlet.MockMvc
import org.springframework.test.web.servlet.get
import org.springframework.test.web.servlet.post
import org.springframework.transaction.support.TransactionTemplate
import java.util.HexFormat
import java.util.UUID

/** `firm.conversation` at its registry default (off): every `/v1` route answers 404, health and `/version` still answer. */
@SpringBootTest(properties = [CONSUMERS_OFF, RELAY_OFF, SWEEP_OFF, SECRET_ON, SCHEDULE_OFF])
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

    @Autowired lateinit var jdbc: JdbcClient

    @Autowired lateinit var tx: TransactionTemplate

    @Test
    fun `with the flag off the service has no records`() {
        val partner = tokens.member(someone(), someone(), listOf("partner"))
        mvc.get("/v1/mailboxes") { header("Authorization", "Bearer $partner") }.andExpect {
            status { isNotFound() }
            jsonPath("$.code") { value("not_found") }
        }
        mvc.post("/v1/mailboxes") { header("Authorization", "Bearer $partner") }.andExpect { status { isNotFound() } }
        mvc.get("/v1/triage-items/${someone()}") { header("Authorization", "Bearer $partner") }.andExpect { status { isNotFound() } }
        mvc.post("/v1/triage-items/bulk") { header("Authorization", "Bearer $partner") }.andExpect { status { isNotFound() } }
        mvc.get("/v1/mail") { header("Authorization", "Bearer $partner") }.andExpect { status { isNotFound() } }
        mvc.post("/v1/mail/${someone()}/send") { header("Authorization", "Bearer $partner") }.andExpect { status { isNotFound() } }
        mvc.get("/v1/templates") { header("Authorization", "Bearer $partner") }.andExpect { status { isNotFound() } }
        mvc.get("/version").andExpect { status { isOk() } }
        mvc.get("/actuator/health/liveness").andExpect { status { isOk() } }
    }

    @Test
    fun `with the flag off the webhook knows no mailbox, even with a good token and signature`() {
        val firm = someone()
        val mailbox = UUID.randomUUID()
        val token = "t".repeat(43)
        tx.execute {
            jdbc
                .sql("select set_config('app.firm_id', ?, true)")
                .param(firm)
                .query(String::class.java)
                .single()
            jdbc
                .sql(
                    "insert into mailbox (id, firm_id, version, status, data, created_at, updated_at) " +
                        "values (?, ?::uuid, 1, 'live', cast(? as jsonb), now(), now())",
                ).params(mailbox, firm, """{"address":"office@example.test","kind":"shared","method":"forwarding"}""")
                .update()
            jdbc
                .sql("insert into mailbox_token (token_hash, firm_id, mailbox_id) values (?, ?::uuid, ?)")
                .params(MailboxService.hashOf(token), firm, mailbox)
                .update()
        }
        val body =
            """{"messageId":"<x@example.test>","from":"anna@example.test",""" +
                """"to":["office@example.test"],"receivedAt":"${TEST_NOW}"}"""
        val timestamp = TEST_NOW.toString()
        val signature = HexFormat.of().formatHex(HmacInboundSignature.sign(INBOUND_SECRET, timestamp, body.toByteArray()))
        mvc
            .post("/v1/inbound/$token") {
                header("X-Signature", signature)
                header("X-Timestamp", timestamp)
                contentType = MediaType.APPLICATION_JSON
                content = body
            }.andExpect { status { isNotFound() } }
        val announced =
            jdbc
                .sql("select count(*) from outbox_event where subject like 'search.%' and payload ->> 'firmId' = ?")
                .param(firm)
                .query(Int::class.java)
                .single()
        announced shouldBe 0
    }
}
