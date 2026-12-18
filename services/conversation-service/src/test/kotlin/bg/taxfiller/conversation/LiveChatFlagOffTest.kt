package bg.taxfiller.conversation

import bg.taxfiller.messaging.ConversationEvents
import io.kotest.matchers.collections.shouldBeEmpty
import io.kotest.matchers.shouldBe
import org.junit.jupiter.api.Test
import org.springframework.boot.test.autoconfigure.web.servlet.AutoConfigureMockMvc
import org.springframework.boot.test.context.SpringBootTest
import org.springframework.context.annotation.Import
import org.springframework.test.web.servlet.post

/** With `firm.live_chat` off (AF15) the chat is as it was: no chat-state routes, no chat events. */
@SpringBootTest(properties = [CONSUMERS_OFF, RELAY_OFF, CONVERSATION_ON, SWEEP_OFF, SECRET_ON, SCHEDULE_OFF])
@AutoConfigureMockMvc
@Import(TestBeans::class)
class LiveChatFlagOffTest : ConversationTestBase() {
    @Test
    fun `no routes and no events while the flag is off`() {
        val firm = newFirm()
        val accountant = accountant(firm)
        val client = someone()
        create("messages", contact(firm, client), mapOf("clientId" to client, "body" to "Example chat text"), someone()).status shouldBe 201
        val answer = create("messages", accountant, mapOf("clientId" to client, "body" to "Example chat text"), someone())
        answer.status shouldBe 201
        get("chat/state?client=$client", accountant).status shouldBe 404
        mvc
            .post("/v1/chat/read?client=$client") { header("Authorization", "Bearer ${accountant.token}") }
            .andReturn()
            .response.status shouldBe 404
        outboxWhere(ConversationEvents.MESSAGE_SENT, "messageId", answer.id).shouldBeEmpty()
    }
}
