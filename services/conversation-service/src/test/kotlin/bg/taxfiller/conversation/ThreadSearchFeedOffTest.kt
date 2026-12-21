package bg.taxfiller.conversation

import io.kotest.matchers.shouldBe
import org.junit.jupiter.api.Test

/** The search feed is off by default (`firm.conversation_search`): threads are made and filed, nothing is announced. */
class ThreadSearchFeedOffTest : ConversationTestBase() {
    @Test
    fun `with the feed off a chat thread and a filed thread announce nothing to the search`() {
        val accountant = accountant(newFirm())
        create("messages", accountant, mapOf("clientId" to someone(), "body" to "Example chat text")).status shouldBe 201
        newItem(accountant)
        val announced =
            jdbc
                .sql("select count(*) from outbox_event where subject like 'search.%' and payload ->> 'firmId' = ?")
                .param(accountant.firm)
                .query(Int::class.java)
                .single()
        announced shouldBe 0
    }
}
