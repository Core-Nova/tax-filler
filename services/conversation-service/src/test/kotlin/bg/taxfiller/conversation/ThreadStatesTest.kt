package bg.taxfiller.conversation

import io.kotest.matchers.shouldBe
import org.junit.jupiter.api.Test
import org.springframework.boot.test.autoconfigure.web.servlet.AutoConfigureMockMvc
import org.springframework.boot.test.context.SpringBootTest
import org.springframework.context.annotation.Import
import org.springframework.http.MediaType
import org.springframework.test.web.servlet.post
import org.springframework.test.web.servlet.put
import java.util.UUID

/**
 * Thread states (AF13, flag `firm.thread_states`): who owes the next answer with the first-reply hours as the target,
 * and unread per member with their own read markers, and the list filters on them.
 */
@SpringBootTest(properties = [CONSUMERS_OFF, RELAY_OFF, STATES_ON, SWEEP_OFF, SECRET_ON, SCHEDULE_OFF])
@AutoConfigureMockMvc
@Import(TestBeans::class)
class ThreadStatesTest : ConversationTestBase() {
    private fun chat(
        who: Member,
        clientId: String,
    ): Answer = create("messages", who, mapOf("clientId" to clientId, "body" to "Example chat text"), someone())

    private fun thread(
        id: String,
        who: Member,
    ) = get("threads/$id", who).body!!["data"]

    private fun mark(
        id: String,
        who: Member,
        path: String,
    ): Answer =
        read(
            mvc
                .post("/v1/threads/$id/$path") { header("Authorization", "Bearer ${who.token}") }
                .andReturn()
                .response,
        )

    private fun hours(
        who: Member,
        hours: Int,
    ) = mvc
        .put("/v1/inbox/settings") {
            header("Authorization", "Bearer ${who.token}")
            contentType = MediaType.APPLICATION_JSON
            content = json.writeValueAsString(mapOf("firstReplyHours" to hours))
        }.andReturn()
        .response.status shouldBe 200

    @Test
    fun `the client writes last, the firm owes the answer, and a reply hands it back`() {
        val firm = newFirm()
        val accountant = accountant(firm)
        val client = someone()
        val contact = contact(firm, client)
        val threadId = chat(contact, client).body!!["data"]["threadId"].asText()
        val waiting = thread(threadId, accountant)
        waiting["waiting"].asText() shouldBe "us"
        waiting["waitingSince"].asText().isNotEmpty() shouldBe true
        waiting.has("replyDueAt") shouldBe false
        waiting["unreadForMe"].asInt() shouldBe 1
        chat(accountant, client).status shouldBe 201
        val answered = thread(threadId, accountant)
        answered["waiting"].asText() shouldBe "client"
        answered.has("waitingSince") shouldBe false
        get("threads?waiting=client", accountant).body!!["items"].size() shouldBe 1
        get("threads?waiting=us", accountant).body!!["items"].size() shouldBe 0
        get("threads?waiting=nobody", accountant).status shouldBe 400
        chat(contact, client).status shouldBe 201
        thread(threadId, accountant)["waiting"].asText() shouldBe "us"
        get("threads?waiting=us", accountant).body!!["items"].size() shouldBe 1
    }

    @Test
    fun `the first-reply hours give a due time and the overdue list`() {
        val firm = newFirm()
        val partner = partner(firm)
        val client = someone()
        val threadId = chat(contact(firm, client), client).body!!["data"]["threadId"].asText()
        thread(threadId, partner).has("overdue") shouldBe false
        hours(partner, 4)
        val fresh = thread(threadId, partner)
        fresh["overdue"].asBoolean() shouldBe false
        fresh["replyDueAt"].asText().isNotEmpty() shouldBe true
        get("threads?overdue=true", partner).body!!["items"].size() shouldBe 0
        inFirm(firm) {
            jdbc
                .sql("update thread set data = jsonb_set(data, '{waitingSince}', to_jsonb(?::text)) where id = ?")
                .params(
                    java.time.Instant
                        .now()
                        .minusSeconds(5 * 3600)
                        .toString(),
                    UUID.fromString(threadId),
                ).update()
        }
        thread(threadId, partner)["overdue"].asBoolean() shouldBe true
        get("threads?overdue=true", partner).body!!["items"].size() shouldBe 1
    }

    @Test
    fun `each member has their own read marker and can mark a thread unread again`() {
        val firm = newFirm()
        val first = accountant(firm)
        val second = accountant(firm)
        val client = someone()
        val contact = contact(firm, client)
        val threadId = chat(contact, client).body!!["data"]["threadId"].asText()
        get("threads?unread=true", first).body!!["items"].size() shouldBe 1
        val marked = mark(threadId, first, "read")
        marked.status shouldBe 200
        marked.body!!["data"]["unreadForMe"].asInt() shouldBe 0
        thread(threadId, second)["unreadForMe"].asInt() shouldBe 1
        get("threads?unread=true", first).body!!["items"].size() shouldBe 0
        get("threads?unread=true", second).body!!["items"].size() shouldBe 1
        chat(contact, client).status shouldBe 201
        thread(threadId, first)["unreadForMe"].asInt() shouldBe 1
        mark(threadId, first, "read").status shouldBe 200
        mark(threadId, first, "unread").body!!["data"]["unreadForMe"].asInt() shouldBe 2
        mark(threadId, accountant(newFirm()), "read").status shouldBe 404
    }

    @Test
    fun `a portal contact sees no state of the thread`() {
        val firm = newFirm()
        val client = someone()
        val contact = contact(firm, client)
        val threadId = chat(contact, client).body!!["data"]["threadId"].asText()
        val own = get("messages?thread=$threadId", contact)
        own.status shouldBe 200
        own.body!!.toString().contains("waitingSince") shouldBe false
    }
}
