package bg.taxfiller.conversation

import io.kotest.matchers.collections.shouldNotContain
import io.kotest.matchers.shouldBe
import org.junit.jupiter.api.Test
import org.springframework.boot.test.autoconfigure.web.servlet.AutoConfigureMockMvc
import org.springframework.boot.test.context.SpringBootTest
import org.springframework.context.annotation.Import
import org.springframework.http.MediaType
import org.springframework.test.web.servlet.post

/** With `firm.inbox_tools` off (AF37) the inbox is as it was: no `wait`, no settings, no overdue fields. */
@SpringBootTest(properties = [CONSUMERS_OFF, RELAY_OFF, CONVERSATION_ON, SWEEP_OFF, SECRET_ON, SCHEDULE_OFF])
@AutoConfigureMockMvc
@Import(TestBeans::class)
class InboxToolsFlagOffTest : ConversationTestBase() {
    @Test
    fun `wait and the settings do not exist while the flag is off`() {
        val accountant = accountant(newFirm())
        val item = newItem(accountant)
        item.body!!["actions"].map { it["key"].asText() } shouldNotContain "wait"
        val waited =
            read(
                mvc
                    .post("/v1/triage-items/${item.id}/wait") {
                        header("Authorization", "Bearer ${accountant.token}")
                        header("If-Match", item.ifMatch())
                        contentType = MediaType.APPLICATION_JSON
                        content = "{}"
                    }.andReturn()
                    .response,
            )
        waited.status shouldBe 404
        get("inbox/settings", accountant).status shouldBe 404
        item.body!!["data"].has("overdue") shouldBe false
        get("triage-items?overdue=true", accountant).body!!["items"].size() shouldBe 0
    }
}
