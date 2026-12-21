package bg.taxfiller.conversation

import io.kotest.matchers.shouldBe
import io.kotest.matchers.string.shouldNotContain
import org.junit.jupiter.api.Test
import java.util.UUID

/** AF58: with `portal.return_documents` off (the default) `about` is ignored on write, as an unknown field, and never returned. */
class AskAboutFlagOffTest : ConversationTestBase() {
    @Test
    fun `about is ignored, even a malformed one, and not stored`() {
        val firm = newFirm()
        val client = someone()
        val contact = contact(firm, client)
        val sent =
            create(
                "messages",
                contact,
                mapOf(
                    "clientId" to client,
                    "body" to "Example question text",
                    "about" to "work:request_item:${UUID.randomUUID()}",
                ),
            )
        sent.status shouldBe 201
        sent.body!!["data"].has("about") shouldBe false
        get("messages/${sent.id}", accountant(firm)).body!!["data"].has("about") shouldBe false
        create("messages", contact, mapOf("clientId" to client, "body" to "Example second text", "about" to "nonsense")).status shouldBe 201
        inFirm(firm) {
            jdbc
                .sql("select data::text from message where id = ?")
                .param(UUID.fromString(sent.id))
                .query(String::class.java)
                .single()
        } shouldNotContain "about"
    }

    @Test
    fun `a message stored while the flag was on is returned without it once the flag is off`() {
        val firm = newFirm()
        val client = someone()
        val sent = create("messages", contact(firm, client), mapOf("clientId" to client, "body" to "Example question text"))
        inFirm(firm) {
            jdbc
                .sql("update message set data = jsonb_set(data, '{about}', to_jsonb(?::text)) where id = ?")
                .params("work:request_item:${UUID.randomUUID()}", UUID.fromString(sent.id))
                .update()
        }
        get("messages/${sent.id}", accountant(firm)).body!!["data"].has("about") shouldBe false
    }
}
