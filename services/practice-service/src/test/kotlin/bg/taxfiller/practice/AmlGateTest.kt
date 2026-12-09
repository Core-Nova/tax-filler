package bg.taxfiller.practice

import bg.taxfiller.messaging.AmlFileEvent
import bg.taxfiller.messaging.ComplianceEvents
import bg.taxfiller.messaging.Event
import bg.taxfiller.messaging.PracticeEvents
import bg.taxfiller.practice.event.ComplianceEventsListener
import io.kotest.matchers.shouldBe
import org.junit.jupiter.api.Test
import org.springframework.beans.factory.annotation.Autowired
import org.springframework.boot.test.context.SpringBootTest
import java.time.Instant
import java.util.UUID

/**
 * AX09: with `firm.aml_required` on, a prospect becomes a client only once compliance-service approved an AML file of
 * it (`compliance.aml.approved.v1`); the approval finishes a waiting activation, by the system.
 */
@SpringBootTest(properties = [CONSUMERS_OFF, RELAY_OFF, "taxfiller.practice.flags.enabled=firm.practice,firm.aml_required", ESIGN_ON])
class AmlGateTest : PracticeTestBase() {
    @Autowired lateinit var compliance: ComplianceEventsListener

    private fun engagement(entityId: String) =
        mapOf(
            "entityId" to entityId,
            "serviceKey" to "vat_monthly",
            "from" to "2026-03-01",
            "fee" to fee("150.00"),
            "feeUnit" to "per_period",
        )

    private fun approve(
        firm: String,
        clientId: String,
    ) {
        val payload =
            AmlFileEvent(
                UUID.randomUUID(),
                Instant.now(),
                UUID.fromString(firm),
                someone(),
                UUID.randomUUID(),
                UUID.fromString(clientId),
                "low",
            )
        compliance.onAmlApproved(Event(ComplianceEvents.AML_APPROVED, json.writeValueAsBytes(payload), payload.eventId.toString(), 1))
    }

    @Test
    fun `an engagement leaves the prospect waiting until its AML file is approved`() {
        val firm = newFirm()
        val partner = partner(firm)
        service(partner, "vat_monthly")
        val client = newClient(partner)
        val entity = entityOf(partner, client.id)
        create("engagements", partner, engagement(entity.id)).status shouldBe 201
        get("clients/${client.id}", partner).body!!["status"]["key"].asText() shouldBe "prospect"
        outboxEvents(PracticeEvents.CLIENT_STATUS_CHANGED, client.id).size shouldBe 0

        approve(firm, client.id)
        get("clients/${client.id}", partner).body!!["status"]["key"].asText() shouldBe "client"
        get("clients/${client.id}/history", partner).body!!["items"][0]["actorId"].asText() shouldBe "system"
        outboxEvents(PracticeEvents.CLIENT_STATUS_CHANGED, client.id).size shouldBe 1
        approve(firm, client.id)
        outboxEvents(PracticeEvents.CLIENT_STATUS_CHANGED, client.id).size shouldBe 1
    }

    @Test
    fun `an approval alone makes no client, and a cleared prospect becomes one with its engagement`() {
        val firm = newFirm()
        val partner = partner(firm)
        service(partner, "vat_monthly")
        val client = newClient(partner)
        approve(firm, client.id)
        get("clients/${client.id}", partner).body!!["status"]["key"].asText() shouldBe "prospect"
        val entity = entityOf(partner, client.id)
        create("engagements", partner, engagement(entity.id)).status shouldBe 201
        get("clients/${client.id}", partner).body!!["status"]["key"].asText() shouldBe "client"
        inFirm(newFirm()) { jdbc.sql("select count(*) from client_aml_gate").query(Int::class.java).single() } shouldBe 0
    }
}
