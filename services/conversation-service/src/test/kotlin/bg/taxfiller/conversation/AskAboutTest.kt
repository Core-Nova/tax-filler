package bg.taxfiller.conversation

import bg.taxfiller.messaging.ConversationEvents
import io.kotest.matchers.shouldBe
import io.kotest.matchers.string.shouldNotContain
import org.junit.jupiter.api.Test
import org.springframework.boot.test.autoconfigure.web.servlet.AutoConfigureMockMvc
import org.springframework.boot.test.context.SpringBootTest
import org.springframework.context.annotation.Import
import org.springframework.http.MediaType
import org.springframework.test.web.servlet.post
import java.util.UUID

/** AF58: a chat message names the line it asks about (`about`), checked for format and kind, returned on every read, never in an event. */
@SpringBootTest(properties = [CONSUMERS_OFF, RELAY_OFF, ABOUT_ON, SWEEP_OFF, SECRET_ON, SCHEDULE_OFF])
@AutoConfigureMockMvc
@Import(TestBeans::class)
class AskAboutTest : ConversationTestBase() {
    private fun item() = "work:request_item:${UUID.randomUUID()}"

    private fun ask(
        who: Member,
        client: String,
        about: Any?,
    ): Answer = create("messages", who, mapOf("clientId" to client, "body" to "Example question text", "about" to about))

    @Test
    fun `a portal contact's message keeps the line it asks about and every read returns it`() {
        val firm = newFirm()
        val accountant = accountant(firm)
        val client = someone()
        val contact = contact(firm, client)
        val about = item()
        val written = ask(contact, client, about)
        written.status shouldBe 201
        written.body!!["data"]["about"].asText() shouldBe about
        val thread = written.body!!["data"]["threadId"].asText()
        get("messages/${written.id}", accountant).body!!["data"]["about"].asText() shouldBe about
        get("messages?thread=$thread", accountant).body!!["items"][0]["data"]["about"].asText() shouldBe about
        get("messages?client=$client", contact).body!!["items"][0]["data"]["about"].asText() shouldBe about
        create("messages", contact, mapOf("clientId" to client, "body" to "Example plain text")).body!!["data"].has("about") shouldBe false
    }

    @Test
    fun `a firm member may name a line too`() {
        val firm = newFirm()
        val client = someone()
        val about = item()
        ask(accountant(firm), client, about).body!!["data"]["about"].asText() shouldBe about
    }

    @Test
    fun `a malformed reference or a kind outside the allow-list is a 400 with the field named`() {
        val firm = newFirm()
        val client = someone()
        val contact = contact(firm, client)
        listOf(
            "nonsense",
            "work:request_item:not-a-uuid",
            "work:request:${UUID.randomUUID()}",
            "filing:case:${UUID.randomUUID()}",
            ":${UUID.randomUUID()}",
        ).forEach { bad ->
            val refused = ask(contact, client, bad)
            refused.status shouldBe 400
            refused.code shouldBe "validation_failed"
            refused.body!!["errors"][0]["field"].asText() shouldBe "about"
        }
        ask(contact, client, 12).status shouldBe 400
    }

    @Test
    fun `the event carries ids only and an about never reaches it`() {
        val firm = newFirm()
        val client = someone()
        val written = ask(contact(firm, client), client, item())
        val events = outboxWhere(ConversationEvents.MESSAGE_RECEIVED, "messageId", written.id)
        events.size shouldBe 1
        events[0].toString() shouldNotContain "work:request_item"
        events[0].toString() shouldNotContain "Example question text"
    }

    @Test
    fun `another client's contact and a caller without a token cannot use it`() {
        val firm = newFirm()
        val client = someone()
        val stranger = contact(firm, someone())
        ask(stranger, client, item()).body!!["errors"][0]["code"].asText() shouldBe "not_found"
        mvc
            .post("/v1/messages") {
                contentType = MediaType.APPLICATION_JSON
                content = json.writeValueAsString(mapOf("clientId" to client, "body" to "x", "about" to item()))
            }.andReturn()
            .response.status shouldBe 401
    }
}
