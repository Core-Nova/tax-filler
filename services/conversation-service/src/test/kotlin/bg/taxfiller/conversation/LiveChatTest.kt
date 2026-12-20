package bg.taxfiller.conversation

import bg.taxfiller.conversation.repository.AbsenceCoverStore
import bg.taxfiller.messaging.ConversationEvents
import bg.taxfiller.messaging.NotifyContract
import io.kotest.matchers.collections.shouldBeEmpty
import io.kotest.matchers.shouldBe
import io.kotest.matchers.string.shouldNotContain
import org.junit.jupiter.api.Test
import org.springframework.beans.factory.annotation.Autowired
import org.springframework.boot.test.autoconfigure.web.servlet.AutoConfigureMockMvc
import org.springframework.boot.test.context.SpringBootTest
import org.springframework.context.annotation.Import
import org.springframework.test.web.servlet.post
import java.util.UUID

/**
 * Live chat (AF15, flag `firm.live_chat`): a read marker per participant of a client's chat, the unread count and the
 * other side's "seen" time, the chat events and the lead's notice when a contact writes. Made-up ids and texts only.
 */
@SpringBootTest(properties = [CONSUMERS_OFF, RELAY_OFF, LIVE_ON, SWEEP_OFF, SECRET_ON, SCHEDULE_OFF])
@AutoConfigureMockMvc
@Import(TestBeans::class)
class LiveChatTest : ConversationTestBase() {
    @Autowired lateinit var leads: AbsenceCoverStore

    private fun chat(
        who: Member,
        clientId: String,
        body: String = "Example chat text",
    ): Answer = create("messages", who, mapOf("clientId" to clientId, "body" to body), someone())

    private fun state(
        who: Member,
        clientId: String,
    ): Answer = get("chat/state?client=$clientId", who)

    private fun markRead(
        who: Member,
        clientId: String,
    ): Answer =
        read(
            mvc
                .post("/v1/chat/read?client=$clientId") { header("Authorization", "Bearer ${who.token}") }
                .andReturn()
                .response,
        )

    @Test
    fun `each side counts the other's messages after its own marker and sees when the other side read`() {
        val firm = newFirm()
        val accountant = accountant(firm)
        val client = someone()
        val contact = contact(firm, client)
        val empty = state(contact, client).body!!
        empty["threadId"].isNull shouldBe true
        empty["unread"].asInt() shouldBe 0
        markRead(contact, client).body!!["threadId"].isNull shouldBe true
        val threadId = chat(contact, client).body!!["data"]["threadId"].asText()
        chat(contact, client).status shouldBe 201
        val firmView = state(accountant, client).body!!
        firmView["threadId"].asText() shouldBe threadId
        firmView["unread"].asInt() shouldBe 2
        firmView["readByOtherAt"].isNull shouldBe false
        firmView["lastMessageAt"].isNull shouldBe false
        state(contact, client).body!!["unread"].asInt() shouldBe 0
        state(contact, client).body!!["readByOtherAt"].isNull shouldBe true
        markRead(accountant, client).body!!["unread"].asInt() shouldBe 0
        state(contact, client).body!!["readByOtherAt"].isNull shouldBe false
        chat(accountant, client).status shouldBe 201
        state(contact, client).body!!["unread"].asInt() shouldBe 1
        state(accountant, client).body!!["unread"].asInt() shouldBe 0
        markRead(contact, client).body!!["unread"].asInt() shouldBe 0
        val second = accountant(firm)
        state(second, client).body!!["unread"].asInt() shouldBe 2
    }

    @Test
    fun `reading and writing raise chat events of ids only, and a contact's message tells the lead`() {
        val firm = newFirm()
        val lead = accountant(firm)
        val client = someone()
        val contact = contact(firm, client)
        inFirm(firm) { leads.leadChanged(UUID.fromString(firm), UUID.fromString(client), lead.sub) }
        val asked = chat(contact, client, "Example question text")
        val threadId = asked.body!!["data"]["threadId"].asText()
        val notices =
            outboxWhere(NotifyContract.REQUESTED, "eventKey", "conversation.client_message").filter {
                it["firmId"].asText() ==
                    firm
            }
        notices.size shouldBe 1
        notices[0]["recipientIds"].map { it.asText() } shouldBe listOf(lead.sub)
        notices[0]["recipientAudience"].asText() shouldBe "member"
        notices[0]["refs"]["threadId"].asText() shouldBe threadId
        notices[0]["refs"]["clientId"].asText() shouldBe client
        notices[0].toString() shouldNotContain "Example question text"
        val answer = chat(lead, client, "Example answer text")
        val sent = outboxWhere(ConversationEvents.MESSAGE_SENT, "messageId", answer.id)
        sent.size shouldBe 1
        sent[0]["threadId"].asText() shouldBe threadId
        sent[0]["clientId"].asText() shouldBe client
        sent[0]["channel"].asText() shouldBe "chat"
        sent[0].toString() shouldNotContain "Example answer text"
        outboxWhere(ConversationEvents.MESSAGE_SENT, "messageId", asked.id).shouldBeEmpty()
        markRead(contact, client).status shouldBe 200
        val reads = outboxWhere(ConversationEvents.CHAT_READ, "threadId", threadId)
        reads.size shouldBe 1
        reads[0]["readerKind"].asText() shouldBe "contact"
        reads[0]["clientId"].asText() shouldBe client
        reads[0]["actorId"].asText() shouldBe contact.sub
    }

    @Test
    fun `nobody reads or marks a chat they may not see`() {
        val firm = newFirm()
        val client = someone()
        val contact = contact(firm, client)
        chat(contact, client).status shouldBe 201
        val other = someone()
        (state(contact, other).status in setOf(403, 404)) shouldBe true
        (markRead(contact, other).status in setOf(403, 404)) shouldBe true
        val foreign = state(accountant(newFirm()), client)
        (foreign.status == 404 || foreign.body!!["threadId"].isNull) shouldBe true
    }
}
