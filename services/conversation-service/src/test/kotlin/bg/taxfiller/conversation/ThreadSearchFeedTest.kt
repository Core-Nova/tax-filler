package bg.taxfiller.conversation

import bg.taxfiller.conversation.service.ThreadSearchFeed
import bg.taxfiller.messaging.SearchEvents
import com.fasterxml.jackson.databind.JsonNode
import io.kotest.matchers.collections.shouldBeEmpty
import io.kotest.matchers.collections.shouldContainExactly
import io.kotest.matchers.shouldBe
import io.kotest.matchers.string.shouldNotContain
import org.junit.jupiter.api.Test
import org.springframework.boot.test.autoconfigure.web.servlet.AutoConfigureMockMvc
import org.springframework.boot.test.context.SpringBootTest
import org.springframework.context.annotation.Import
import org.springframework.http.MediaType
import org.springframework.test.web.servlet.post

/** The firm search feed (AX12): a thread is announced by kind, client group and state only, never by subject, address or text. */
@SpringBootTest(properties = [CONSUMERS_OFF, RELAY_OFF, SEARCH_FEED_ON, SWEEP_OFF, SECRET_ON, SCHEDULE_OFF])
@AutoConfigureMockMvc
@Import(TestBeans::class)
class ThreadSearchFeedTest : ConversationTestBase() {
    private fun docs(
        subject: String,
        docId: String,
    ): List<JsonNode> = outboxWhere(subject, "docId", docId)

    private fun file(
        item: Answer,
        who: Member,
        client: String,
    ) = read(
        mvc
            .post("/v1/triage-items/${item.id}/file") {
                header("Authorization", "Bearer ${who.token}")
                header("If-Match", item.ifMatch())
                contentType = MediaType.APPLICATION_JSON
                content = json.writeValueAsString(mapOf("clientId" to client))
            }.andReturn()
            .response,
    )

    private fun threadOf(item: Answer) = item.body!!["data"]["threadId"].asText()

    @Test
    fun `an unfiled thread is not announced, filing announces it, archiving and reopening announce its state`() {
        val accountant = accountant(newFirm())
        val item = newItem(accountant)
        val thread = threadOf(item)
        docs(SearchEvents.DOC_UPSERTED, thread).shouldBeEmpty()
        val client = someone()
        file(item, accountant, client).status shouldBe 200
        val filed = docs(SearchEvents.DOC_UPSERTED, thread).single()
        filed["docType"].asText() shouldBe "thread"
        filed["clientId"].asText() shouldBe client
        filed["firmId"].asText() shouldBe accountant.firm
        filed["state"].asText() shouldBe "open"
        filed["label"].asText() shouldBe ThreadSearchFeed.LABEL
        val open = get("threads/$thread", accountant)
        val archived = move("threads/$thread", accountant, open.ifMatch(), "archived")
        archived.status shouldBe 200
        move("threads/$thread", accountant, archived.ifMatch(), "open").status shouldBe 200
        docs(SearchEvents.DOC_UPSERTED, thread).map { it["state"].asText() } shouldContainExactly listOf("open", "archived", "open")
        docs(SearchEvents.DOC_REMOVED, thread).shouldBeEmpty()
    }

    @Test
    fun `a client's chat thread is announced when it is made and again when a message reopens it`() {
        val accountant = accountant(newFirm())
        val client = someone()
        val first = create("messages", accountant, mapOf("clientId" to client, "body" to "Example chat text"))
        first.status shouldBe 201
        val thread = first.body!!["data"]["threadId"].asText()
        docs(SearchEvents.DOC_UPSERTED, thread).single()["clientId"].asText() shouldBe client
        move("threads/$thread", accountant, get("threads/$thread", accountant).ifMatch(), "archived").status shouldBe 200
        create("messages", accountant, mapOf("threadId" to thread, "body" to "Example second text")).status shouldBe 201
        docs(SearchEvents.DOC_UPSERTED, thread).map { it["state"].asText() } shouldContainExactly listOf("open", "archived", "open")
    }

    @Test
    fun `a message and a counter change announce nothing new, and no entry names a message`() {
        val accountant = accountant(newFirm())
        val client = someone()
        val first = create("messages", accountant, mapOf("clientId" to client, "body" to "Example chat text"))
        val thread = first.body!!["data"]["threadId"].asText()
        create("messages", accountant, mapOf("threadId" to thread, "body" to "Example second text")).status shouldBe 201
        docs(SearchEvents.DOC_UPSERTED, thread).size shouldBe 1
        outboxWhere(SearchEvents.DOC_UPSERTED, "docId", first.id).shouldBeEmpty()
    }

    @Test
    fun `an entry carries the client group of a restricted client, and no subject, address, body or note`() {
        val firm = newFirm()
        val partner = partner(firm)
        val accountant = accountant(firm)
        val (_, token) = newMailbox(partner)
        val subject = "Example-private-subject-${someone().take(8)}"
        inbound(token, mail(extra = mapOf("subject" to subject, "text" to "Example-private-body-text"))).status shouldBe 202
        val items = get("triage-items?q=anna@example.test", accountant).body!!["items"]
        val item = get("triage-items/${items[0]["id"].asText()}", accountant)
        val client = someone()
        restrict(firm, client, partner.sub)
        file(item, partner, client).status shouldBe 200
        val thread = threadOf(item)
        val entry = docs(SearchEvents.DOC_UPSERTED, thread).single()
        entry["clientId"].asText() shouldBe client
        val stored = entry.toString()
        listOf(subject, "anna@example.test", "Example-private-body-text", "example.test").forEach { stored shouldNotContain it }
        val fields =
            entry
                .fieldNames()
                .asSequence()
                .toList()
                .sorted()
        fields shouldContainExactly listOf("actorId", "clientId", "docId", "docType", "eventId", "firmId", "label", "occurredAt", "state")
        val everySearchEntry =
            jdbc
                .sql("select payload::text from outbox_event where subject like 'search.doc.%' and payload ->> 'firmId' = ?")
                .param(firm)
                .query(String::class.java)
                .list()
        val secrets = listOf(subject, "anna@example.test", "Example-private-body-text")
        everySearchEntry.forEach { payload -> secrets.forEach { payload shouldNotContain it } }
    }
}
