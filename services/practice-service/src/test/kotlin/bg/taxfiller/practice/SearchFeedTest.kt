package bg.taxfiller.practice

import bg.taxfiller.messaging.SearchEvents
import io.kotest.matchers.collections.shouldContainExactly
import io.kotest.matchers.shouldBe
import io.kotest.matchers.string.shouldNotContain
import org.junit.jupiter.api.Test

/** The search feed (AX12): names go out through the outbox in the transaction of the change, nothing else of the record. */
class SearchFeedTest : PracticeTestBase() {
    private fun feed(
        subject: String,
        docId: String,
    ) = outboxWhere(subject, "docId", docId)

    @Test
    fun `a client, an entity and a contact are announced on create and rename, and forgotten on delete, with their name only`() {
        val firm = newFirm()
        val partner = partner(firm)
        val client = newClient(partner, "Example Family")
        val upserted = feed(SearchEvents.DOC_UPSERTED, client.id).single()
        upserted["docType"].asText() shouldBe "client"
        upserted["label"].asText() shouldBe "Example Family"
        upserted["clientId"].asText() shouldBe client.id
        upserted["state"].asText() shouldBe "prospect"
        upserted["firmId"].asText() shouldBe firm

        val renamed = patch("clients/${client.id}", partner, client.ifMatch(), mapOf("name" to "Example Clan"))
        renamed.status shouldBe 200
        feed(SearchEvents.DOC_UPSERTED, client.id).map { it["label"].asText() } shouldContainExactly
            listOf("Example Family", "Example Clan")
        patch("clients/${client.id}", partner, renamed.ifMatch(), mapOf("name" to "Example Clan")).status shouldBe 200
        feed(SearchEvents.DOC_UPSERTED, client.id).size shouldBe 2

        val entityBody = mapOf("clientId" to client.id, "name" to "Example Ltd", "entityKind" to "company", "registerId" to "000000000")
        val entity = create("entities", partner, entityBody)
        val roles = listOf(mapOf("role" to "approver"))
        val contactBody = mapOf("clientId" to client.id, "name" to "Example Signer", "email" to "signer@example.test", "roles" to roles)
        val contact = create("contacts", partner, contactBody)
        feed(SearchEvents.DOC_UPSERTED, entity.id).single()["docType"].asText() shouldBe "entity"
        feed(SearchEvents.DOC_UPSERTED, contact.id).single()["docType"].asText() shouldBe "person"

        delete("contacts/${contact.id}", partner, contact.ifMatch()).status shouldBe 204
        val removed = feed(SearchEvents.DOC_REMOVED, contact.id).single()
        removed.has("label") shouldBe false
        removed["clientId"].asText() shouldBe client.id

        val upserts = outboxWhere(SearchEvents.DOC_UPSERTED, "clientId", client.id)
        (upserts + outboxWhere(SearchEvents.DOC_REMOVED, "clientId", client.id)).joinToString { it.toString() }.run {
            shouldNotContain("signer@example.test")
            shouldNotContain("000000000")
        }
    }
}
