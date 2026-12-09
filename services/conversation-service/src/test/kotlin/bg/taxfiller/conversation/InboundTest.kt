package bg.taxfiller.conversation

import bg.taxfiller.messaging.ConversationEvents
import io.kotest.matchers.shouldBe
import org.junit.jupiter.api.Test
import org.springframework.http.MediaType
import org.springframework.test.web.servlet.post
import java.time.Instant

/** The provider's inbound webhook: signature, time, token, size, repeats, threads, paused mailboxes and sealed bodies. */
class InboundTest : ConversationTestBase() {
    private fun count(
        firm: String,
        sql: String,
        vararg params: Any,
    ): Int =
        inFirm(firm) {
            jdbc
                .sql(sql)
                .params(*params)
                .query(Int::class.java)
                .single()
        }

    @Test
    fun `a call is refused before anything is read unless it is the provider's, recent and for a known mailbox`() {
        val partner = partner(newFirm())
        val (_, token) = newMailbox(partner)
        val body = mail()
        inbound(token, body, secret = "some-other-secret").status shouldBe 401
        inbound(token, body, signature = "0".repeat(64)).status shouldBe 401
        inbound(token, body, signature = "not-hex").status shouldBe 401
        inbound(token, body, timestamp = Instant.now().minusSeconds(600).toString()).status shouldBe 401
        inbound(token, body, timestamp = "yesterday").status shouldBe 401
        val refused = inbound("x".repeat(43), body)
        refused.status shouldBe 404
        inbound("short", body).status shouldBe 404
        inbound(token, mail(extra = mapOf("from" to null))).status shouldBe 400
        inbound(token, mail(extra = mapOf("padding" to "p".repeat(1_100_000)))).status shouldBe 413
        get("triage-items", partner).body!!["items"].size() shouldBe 0
        json.readTree(refused.contentAsString)["code"].asText() shouldBe "not_found"
    }

    @Test
    fun `a repeat of a provider message makes nothing, and a reply joins the thread of the message it answers`() {
        val firm = newFirm()
        val partner = partner(firm)
        val (mailbox, token) = newMailbox(partner)
        val first = mail()
        inbound(token, first).status shouldBe 202
        inbound(token, first).status shouldBe 202
        count(firm, "select count(*) from triage_item") shouldBe 1
        count(firm, "select count(*) from message") shouldBe 1
        val item = get("triage-items?mailbox=${mailbox.id}", partner).body!!["items"][0]
        val client = someone()
        val filed =
            mvc
                .post("/v1/triage-items/${item["id"].asText()}/file") {
                    header("Authorization", "Bearer ${partner.token}")
                    header("If-Match", "\"${item["version"].asInt()}\"")
                    contentType = MediaType.APPLICATION_JSON
                    content = json.writeValueAsString(mapOf("clientId" to client))
                }.andReturn()
                .response
        filed.status shouldBe 200

        inbound(token, mail(extra = mapOf("inReplyTo" to first["messageId"]))).status shouldBe 202
        count(firm, "select count(*) from thread") shouldBe 1
        count(firm, "select (data ->> 'messageCount')::int from thread") shouldBe 2
        count(firm, "select count(*) from message where client_id = ?::uuid", client) shouldBe 2
        val items = get("triage-items?client=$client", partner).body!!["items"]
        items.size() shouldBe 2
        items.forEach { it["data"]["threadId"].asText() shouldBe item["data"]["threadId"].asText() }
        inbound(token, mail()).status shouldBe 202
        count(firm, "select count(*) from thread") shouldBe 2
    }

    @Test
    fun `a paused mailbox takes nothing, and bodies, subjects and senders are stored sealed and kept out of events`() {
        val firm = newFirm()
        val partner = partner(firm)
        val (mailbox, token) = newMailbox(partner)
        inbound(token, mail(extra = mapOf("text" to "Example Secret Body", "subject" to "Example Secret Subject"))).status shouldBe 202
        count(firm, "select count(*) from sealed_content where payload like '%Secret%'") shouldBe 0
        count(firm, "select count(*) from sealed_content") shouldBe 3
        count(firm, "select count(*) from message where data::text like '%Secret%' or data ->> 'body' is not null") shouldBe 0
        count(firm, "select count(*) from inbound_message where attachments::text like '%example%'") shouldBe 0
        val events =
            outboxWhere(ConversationEvents.TRIAGE_ITEM_CREATED, "firmId", firm) +
                outboxWhere(ConversationEvents.MESSAGE_RECEIVED, "firmId", firm)
        events.size shouldBe 2
        events.forEach {
            it.toString().contains("Secret") shouldBe false
            it.toString().contains("example.test") shouldBe false
        }
        outboxWhere(ConversationEvents.MESSAGE_RECEIVED, "firmId", firm)[0]["channel"].asText() shouldBe "email"

        val live = get("mailboxes/${mailbox.id}", partner)
        move("mailboxes/${mailbox.id}", partner, live.ifMatch(), "paused").status shouldBe 200
        inbound(token, mail()).status shouldBe 202
        count(firm, "select count(*) from triage_item") shouldBe 1
    }

    @Test
    fun `attachments are kept as the provider's references and counted on the item`() {
        val firm = newFirm()
        val partner = partner(firm)
        val (_, token) = newMailbox(partner)
        val attachments =
            listOf(
                mapOf("contentRef" to "ref-1", "mimeType" to "application/pdf", "sizeBytes" to 1200),
                mapOf(
                    "contentRef" to "ref-2",
                ),
            )
        inbound(token, mail(extra = mapOf("attachments" to attachments))).status shouldBe 202
        get("triage-items", partner).body!!["items"][0]["data"]["attachmentCount"].asInt() shouldBe 2
        count(firm, "select jsonb_array_length(attachments) from inbound_message") shouldBe 2
        inbound(token, mail(extra = mapOf("attachments" to listOf(mapOf("mimeType" to "x"))))).status shouldBe 400
    }
}
