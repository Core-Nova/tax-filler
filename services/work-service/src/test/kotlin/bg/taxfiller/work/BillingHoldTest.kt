package bg.taxfiller.work

import bg.taxfiller.messaging.BillingEvents
import bg.taxfiller.messaging.Event
import bg.taxfiller.messaging.FirmInvoiceEvent
import bg.taxfiller.work.event.BillingEventsListener
import io.kotest.matchers.collections.shouldContainExactly
import io.kotest.matchers.shouldBe
import org.junit.jupiter.api.Test
import org.springframework.beans.factory.annotation.Autowired
import java.time.Instant
import java.util.UUID

/** billing-service's "pause on overdue" (AX10): an overdue invoice holds its client group's new jobs until paid or credited. */
class BillingHoldTest : WorkTestBase() {
    @Autowired lateinit var billing: BillingEventsListener

    @Suppress("LongParameterList") // the parts of the event a test varies, all but three with a default
    private fun event(
        firm: String,
        client: String,
        invoice: UUID,
        pauseWork: Boolean? = null,
        days: Int? = null,
        at: Instant = TEST_NOW,
    ) = FirmInvoiceEvent(
        UUID.randomUUID(),
        at,
        UUID.fromString(firm),
        null,
        invoice,
        UUID.fromString(client),
        days = days,
        pauseWork = pauseWork,
    )

    private fun overdue(e: FirmInvoiceEvent) =
        billing.onInvoiceOverdue(Event(BillingEvents.FIRM_INVOICE_OVERDUE, json.writeValueAsBytes(e), e.eventId.toString(), 1))

    private fun paid(e: FirmInvoiceEvent) =
        billing.onInvoicePaid(Event(BillingEvents.FIRM_INVOICE_PAID, json.writeValueAsBytes(e), e.eventId.toString(), 1))

    private fun credited(e: FirmInvoiceEvent) =
        billing.onInvoiceCredited(Event(BillingEvents.FIRM_INVOICE_CREDITED, json.writeValueAsBytes(e), e.eventId.toString(), 1))

    @Test
    fun `new jobs of a held client are marked until its last overdue invoice is paid or credited`() {
        val firm = newFirm()
        val partner = partner(firm)
        val client = someone()
        val before = newJob(partner, client)
        val first = UUID.randomUUID()
        val second = UUID.randomUUID()
        overdue(event(firm, client, first, pauseWork = true, days = 3))
        overdue(event(firm, client, second, pauseWork = true, days = 1))
        val held = newJob(partner, client)
        held.body!!["data"]["billingHold"].asBoolean() shouldBe true
        newJob(partner).body!!["data"].has("billingHold") shouldBe false
        get("jobs/${before.id}", partner).body!!["data"].has("billingHold") shouldBe false
        patch("jobs/${held.id}", partner, held.ifMatch(), mapOf("billingHold" to false, "title" to "Renamed"))
            .body!!["data"]["billingHold"]
            .asBoolean() shouldBe true
        paid(event(firm, client, first))
        get("jobs/${held.id}", partner).body!!["data"]["billingHold"].asBoolean() shouldBe true
        val last = event(firm, client, second)
        credited(last)
        credited(last)
        val freed = get("jobs/${held.id}", partner)
        freed.body!!["data"].has("billingHold") shouldBe false
        val line = get("jobs/${held.id}/history", partner).body!!["items"][0]
        line["actorId"].asText() shouldBe "system"
        line["changes"].map { it.asText() } shouldContainExactly listOf("billingHold")
        newJob(partner, client).body!!["data"].has("billingHold") shouldBe false
    }

    @Test
    fun `an overdue event that comes after the payment it is older than holds nothing`() {
        val firm = newFirm()
        val partner = partner(firm)
        val client = someone()
        val invoice = UUID.randomUUID()
        paid(event(firm, client, invoice, at = TEST_NOW.plusSeconds(60)))
        overdue(event(firm, client, invoice, pauseWork = true, days = 3))
        newJob(partner, client).body!!["data"].has("billingHold") shouldBe false
        overdue(event(firm, client, UUID.randomUUID(), pauseWork = true, days = 3))
        newJob(partner, client).body!!["data"]["billingHold"].asBoolean() shouldBe true
    }

    @Test
    fun `an overdue invoice without the firm's pause, or of another firm, holds nothing`() {
        val firm = newFirm()
        val partner = partner(firm)
        val client = someone()
        overdue(event(firm, client, UUID.randomUUID(), pauseWork = false, days = 2))
        overdue(event(newFirm(), client, UUID.randomUUID(), pauseWork = true, days = 2))
        newJob(partner, client).body!!["data"].has("billingHold") shouldBe false
        newJob(partner, client, extra = mapOf("billingHold" to true)).body!!["data"].has("billingHold") shouldBe false
    }
}
