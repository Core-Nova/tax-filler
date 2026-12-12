package bg.taxfiller.work

import bg.taxfiller.messaging.DocumentEvents
import bg.taxfiller.messaging.DocumentReceived
import bg.taxfiller.messaging.Event
import bg.taxfiller.work.event.WorkCommandListener
import io.kotest.matchers.shouldBe
import org.junit.jupiter.api.Test
import org.springframework.beans.factory.annotation.Autowired
import java.time.Instant
import java.util.UUID

/** document-service's `document.received` marks the request item received (AX11), only where it matches, once. */
class DocumentReceivedTest : WorkTestBase() {
    @Autowired lateinit var documents: WorkCommandListener

    private fun requestOf(
        firm: String,
        client: String,
    ): Pair<Answer, List<String>> {
        val body =
            mapOf(
                "title" to "Example monthly documents",
                "clientId" to client,
                "channels" to listOf("portal"),
                "items" to listOf(mapOf("title" to "Example statements"), mapOf("title" to "Example invoices")),
            )
        val request = create("requests", accountant(firm), body)
        request.status shouldBe 201
        return request to request.body!!["data"]["items"].map { it["id"].asText() }
    }

    private fun deliver(
        firm: String,
        client: String?,
        item: String,
        document: UUID = UUID.randomUUID(),
        eventId: UUID = UUID.randomUUID(),
    ) {
        val event =
            DocumentReceived(
                eventId,
                Instant.now(),
                UUID.fromString(firm),
                someone(),
                document,
                UUID.fromString(item),
                client?.let(UUID::fromString),
            )
        documents.onDocumentReceived(Event(DocumentEvents.RECEIVED, json.writeValueAsBytes(event), eventId.toString(), 1))
    }

    @Test
    fun `the item is marked received with the document id, then the request completes, as the system, once per event`() {
        val firm = newFirm()
        val client = someone()
        val (request, items) = requestOf(firm, client)
        val doc = UUID.randomUUID()
        val event = UUID.randomUUID()
        deliver(firm, client, items[0], doc, event)
        deliver(firm, client, items[0], doc, event)
        deliver(firm, client, items[0], doc)
        val partner = partner(firm)
        val partial = get("requests/${request.id}", partner)
        partial.body!!["status"]["key"].asText() shouldBe "partial"
        partial.body!!["data"]["items"][0]["received"].asBoolean() shouldBe true
        partial.body!!["data"]["items"][0]["documentId"].asText() shouldBe doc.toString()
        partial.version shouldBe request.version + 1
        deliver(firm, client, items[1])
        get("requests/${request.id}", partner).body!!["status"]["key"].asText() shouldBe "complete"
        get("requests/${request.id}/history", partner).body!!["items"][0]["actorId"].asText() shouldBe "system"
    }

    @Test
    fun `an item already in keeps its document, and nothing moves for another client, another firm, no such item or a cancelled request`() {
        val firm = newFirm()
        val client = someone()
        val (request, items) = requestOf(firm, client)
        val partner = partner(firm)
        val first = UUID.randomUUID()
        deliver(firm, client, items[0], first)
        val before = get("requests/${request.id}", partner)
        deliver(firm, client, items[0])
        deliver(firm, someone(), items[1])
        deliver(firm, null, items[1])
        deliver(newFirm(), client, items[1])
        deliver(firm, client, someone())
        val after = get("requests/${request.id}", partner)
        after.version shouldBe before.version
        after.body!!["data"]["items"][0]["documentId"].asText() shouldBe first.toString()
        after.body!!["data"]["items"][1]["received"].asBoolean() shouldBe false

        val (other, otherItems) = requestOf(firm, client)
        move("requests/${other.id}", partner, other.ifMatch(), "cancelled").status shouldBe 200
        val cancelled = get("requests/${other.id}", partner)
        deliver(firm, client, otherItems[0])
        get("requests/${other.id}", partner).version shouldBe cancelled.version
    }
}
