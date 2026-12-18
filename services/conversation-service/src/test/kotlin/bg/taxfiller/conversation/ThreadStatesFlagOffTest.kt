package bg.taxfiller.conversation

import io.kotest.matchers.shouldBe
import org.junit.jupiter.api.Test
import org.springframework.boot.test.autoconfigure.web.servlet.AutoConfigureMockMvc
import org.springframework.boot.test.context.SpringBootTest
import org.springframework.context.annotation.Import
import org.springframework.test.web.servlet.post

/** With `firm.thread_states` off (AF13) a thread is as it was: no state fields, no read routes, no state filters. */
@SpringBootTest(properties = [CONSUMERS_OFF, RELAY_OFF, CONVERSATION_ON, SWEEP_OFF, SECRET_ON, SCHEDULE_OFF])
@AutoConfigureMockMvc
@Import(TestBeans::class)
class ThreadStatesFlagOffTest : ConversationTestBase() {
    @Test
    fun `no fields, routes or filters exist while the flag is off`() {
        val firm = newFirm()
        val accountant = accountant(firm)
        val client = someone()
        val written = create("messages", contact(firm, client), mapOf("clientId" to client, "body" to "Example chat text"), someone())
        val threadId = written.body!!["data"]["threadId"].asText()
        val data = get("threads/$threadId", accountant).body!!["data"]
        listOf("waiting", "waitingSince", "lastDirection", "replyDueAt", "overdue", "unreadForMe").forEach { data.has(it) shouldBe false }
        mvc
            .post("/v1/threads/$threadId/read") { header("Authorization", "Bearer ${accountant.token}") }
            .andReturn()
            .response.status shouldBe 404
        get("threads?waiting=us", accountant).status shouldBe 404
        get("threads?unread=true", accountant).status shouldBe 404
        get("threads", accountant).body!!["items"].size() shouldBe 1
    }
}
