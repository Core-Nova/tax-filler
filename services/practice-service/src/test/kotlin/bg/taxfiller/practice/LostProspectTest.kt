package bg.taxfiller.practice

import bg.taxfiller.messaging.PracticeEvents
import io.kotest.matchers.collections.shouldContainExactly
import io.kotest.matchers.shouldBe
import org.junit.jupiter.api.Test

/** V47, L1-23: a prospect closed as lost and reopened, by hand or with its lead, and what other services hear of it. */
class LostProspectTest : JourneyTestBase() {
    private fun announced(clientId: String): List<String> =
        outboxEvents(PracticeEvents.CLIENT_STATUS_CHANGED, clientId).map { "${it["from"].asText()}>${it["to"].asText()}" }

    private fun statusOf(
        who: Member,
        clientId: String,
    ): String = get("clients/$clientId", who).body!!["status"]["key"].asText()

    @Test
    fun `a prospect is closed as lost and reopened, each announced once`() {
        val firm = newFirm()
        val partner = partner(firm)
        val client = newClient(partner)
        client.body!!["actions"].map { it["key"].asText() }.contains("lose") shouldBe true
        move("clients/${client.id}", member(firm, "read-only"), client.ifMatch(), "lost").status shouldBe 403
        val lost = move("clients/${client.id}", partner, client.ifMatch(), "lost")
        lost.status shouldBe 200
        move("clients/${client.id}", partner, lost.ifMatch(), "client").code shouldBe "transition_not_allowed"
        val reopened = move("clients/${client.id}", partner, lost.ifMatch(), "prospect")
        reopened.body!!["status"]["key"].asText() shouldBe "prospect"
        announced(client.id) shouldContainExactly listOf("prospect>lost", "lost>prospect")
        val event = outboxEvents(PracticeEvents.CLIENT_STATUS_CHANGED, client.id).first()
        event.fieldNames().asSequence().toSet() shouldBe setOf("eventId", "occurredAt", "firmId", "actorId", "clientId", "from", "to")
    }

    @Test
    fun `only a prospect is lost, and one who starts after all becomes a client`() {
        val firm = newFirm()
        val partner = partner(firm)
        service(partner, "vat_monthly")
        val client = newClient(partner)
        move("clients/${client.id}", partner, client.ifMatch(), "lost").status shouldBe 200
        val entity = entityOf(partner, client.id)
        create(
            "engagements",
            partner,
            mapOf("entityId" to entity.id, "serviceKey" to "vat_monthly", "from" to "2026-03-01", "fee" to fee("10.00")),
        ).status shouldBe 201
        announced(client.id) shouldContainExactly listOf("prospect>lost", "lost>client")
        val now = get("clients/${client.id}", partner)
        move("clients/${client.id}", partner, now.ifMatch(), "lost").code shouldBe "transition_not_allowed"
    }

    @Test
    fun `a public-page prospect is closed and opened again with its lead, and a client is not`() {
        val firm = newFirm()
        val partner = partner(firm)
        openPage(partner, emptyList())
        val signup = knownSignup(firm)
        verified(firm, signup)
        val row = selfSignupRow(firm, signup)!!
        val clientId = row["clientId"] as String
        val path = "leads/${row["leadId"]}"
        val lost = move(path, partner, get(path, partner).ifMatch(), "lost", mapOf("lostReason" to "price"))
        lost.status shouldBe 200
        statusOf(partner, clientId) shouldBe "lost"
        val again = move(path, partner, lost.ifMatch(), "new")
        statusOf(partner, clientId) shouldBe "prospect"
        announced(clientId) shouldContainExactly listOf("prospect>lost", "lost>prospect")

        makeActiveClient(firm, clientId)
        move(path, partner, again.ifMatch(), "lost", mapOf("lostReason" to "price")).status shouldBe 200
        statusOf(partner, clientId) shouldBe "client"
    }
}
