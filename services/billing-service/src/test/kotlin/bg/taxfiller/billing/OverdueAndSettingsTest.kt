package bg.taxfiller.billing

import bg.taxfiller.billing.service.OverdueSweepService
import bg.taxfiller.messaging.BillingEvents
import bg.taxfiller.messaging.Event
import bg.taxfiller.messaging.FirmEvents
import bg.taxfiller.messaging.MemberDeactivated
import bg.taxfiller.messaging.NotifyContract
import com.fasterxml.jackson.databind.JsonNode
import io.kotest.matchers.collections.shouldContainExactly
import io.kotest.matchers.shouldBe
import org.junit.jupiter.api.Test
import org.springframework.beans.factory.annotation.Autowired
import java.time.LocalDate
import java.time.ZoneId
import java.util.UUID

/** The overdue sweep, its event and notices, and the firm's billing settings. */
class OverdueAndSettingsTest : BillingTestBase() {
    @Autowired lateinit var sweep: OverdueSweepService

    private fun today(): LocalDate = LocalDate.now(ZoneId.of("Europe/Sofia"))

    /** An invoice of [clientId] issued by [who] that was due [daysAgo] days ago. */
    private fun dueAgo(
        who: Member,
        clientId: String,
        daysAgo: Long,
    ): Answer {
        val body =
            mapOf(
                "clientId" to clientId,
                "period" to "2026-11",
                "dueDate" to today().minusDays(daysAgo).toString(),
                "lines" to listOf(mapOf("description" to "Monthly bookkeeping", "unitPrice" to "100.00")),
            )
        val draft = create("invoices", who, body).also { it.status shouldBe 201 }
        return issue(draft, who)
    }

    private fun drain() {
        while (sweep.runOnce(500) == 500) {
            // other tests' invoices may be due too
        }
    }

    private fun notices(
        key: String,
        invoiceId: String,
    ): List<JsonNode> = outboxWhere(NotifyContract.REQUESTED, "eventKey", key).filter { it["refs"]["invoiceId"].asText() == invoiceId }

    @Test
    fun `an invoice unpaid after its due date becomes overdue once, with its event and notices`() {
        val firm = newFirm()
        val partner = partner(firm)
        val client = someone()
        val contact = contact(firm, client)
        val late = dueAgo(partner, client, 3)
        val notYet = dueAgo(partner, client, 0)
        val partial = dueAgo(partner, client, 1)
        pay(partial, partner, "10.00")
        drain()
        get("invoices/${late.id}", partner).body!!["status"]["key"].asText() shouldBe "overdue"
        get("invoices/${notYet.id}", partner).body!!["status"]["key"].asText() shouldBe "issued"
        get("invoices/${partial.id}", partner).body!!["status"]["key"].asText() shouldBe "overdue"
        val line = get("invoices/${late.id}/history", partner).body!!["items"][0]
        line["actorId"].asText() shouldBe "system"
        line["to"].asText() shouldBe "overdue"
        val event = outboxWhere(BillingEvents.FIRM_INVOICE_OVERDUE, "invoiceId", late.id).single()
        event["days"].asInt() shouldBe 3
        event["pauseWork"].asBoolean() shouldBe false
        event["clientId"].asText() shouldBe client
        notices("billing.invoice.overdue", late.id).single()["recipientIds"].map { it.asText() } shouldContainExactly listOf(contact.sub)
        notices("billing.invoice.overdue", late.id).single()["recipientAudience"].asText() shouldBe "contact"
        notices("billing.invoice.overdue_lead", late.id).single()["recipientAudience"].asText() shouldBe "member"
        notices("billing.invoice.overdue_lead", late.id).single()["recipientIds"].map { it.asText() } shouldContainExactly
            listOf(partner.sub)
        drain()
        outboxWhere(BillingEvents.FIRM_INVOICE_OVERDUE, "invoiceId", late.id).size shouldBe 1
        val current = get("invoices/${late.id}", partner)
        current.body!!["actions"].map { it["key"].asText() } shouldContainExactly listOf("credit")
        pay(current, partner, "120.00").body!!["status"]["key"].asText() shouldBe "paid"
    }

    @Test
    fun `the firm's overdue days and pause setting shape the sweep`() {
        val firm = newFirm()
        val partner = partner(firm)
        put("settings", partner, mapOf("overdueDays" to 5, "pauseOnOverdue" to true)).status shouldBe 200
        val grace = dueAgo(partner, someone(), 5)
        val late = dueAgo(partner, someone(), 6)
        drain()
        get("invoices/${grace.id}", partner).body!!["status"]["key"].asText() shouldBe "issued"
        get("invoices/${late.id}", partner).body!!["status"]["key"].asText() shouldBe "overdue"
        outboxWhere(BillingEvents.FIRM_INVOICE_OVERDUE, "invoiceId", late.id).single()["pauseWork"].asBoolean() shouldBe true
    }

    @Test
    fun `a deactivated issuer and a client without contacts get no notices`() {
        val firm = newFirm()
        val partner = partner(firm)
        val late = dueAgo(partner, someone(), 2)
        memberEvents.onDeactivated(deactivation(partner))
        drain()
        notices("billing.invoice.overdue", late.id).size shouldBe 0
        notices("billing.invoice.overdue_lead", late.id).size shouldBe 0
        outboxWhere(BillingEvents.FIRM_INVOICE_OVERDUE, "invoiceId", late.id).size shouldBe 1
    }

    @Test
    fun `settings have defaults, keep what a change leaves out and are changed by partners only`() {
        val firm = newFirm()
        val partner = partner(firm)
        val defaults = get("settings", accountant(firm))
        defaults.status shouldBe 200
        defaults.body!!["paymentTermDays"].asInt() shouldBe 14
        defaults.body!!["pauseOnOverdue"].asBoolean() shouldBe false
        defaults.body!!["overdueDays"].asInt() shouldBe 0
        defaults.body!!["firstInvoiceNumber"].asLong() shouldBe 1
        defaults.body!!["seriesStarted"].asBoolean() shouldBe false
        put("settings", accountant(firm), mapOf("pauseOnOverdue" to true)).status shouldBe 403
        get("settings", member(firm, "reception")).status shouldBe 403
        val changed = put("settings", partner, mapOf("paymentTermDays" to 30))
        changed.body!!["paymentTermDays"].asInt() shouldBe 30
        put("settings", partner, mapOf("pauseOnOverdue" to true)).body!!["paymentTermDays"].asInt() shouldBe 30
        put("settings", partner, mapOf("paymentTermDays" to 121)).code shouldBe "validation_failed"
        get("settings", partner(newFirm())).body!!["paymentTermDays"].asInt() shouldBe 14
        val issued = issue(newInvoice(partner), partner)
        issued.body!!["data"]["dueDate"].asText() shouldBe today().plusDays(30).toString()
    }

    @Test
    fun `the first invoice number starts the series and is fixed once a number was given`() {
        val firm = newFirm()
        val partner = partner(firm)
        put("settings", partner, mapOf("firstInvoiceNumber" to 2_000_000_000L)).body!!["firstInvoiceNumber"].asLong() shouldBe
            2_000_000_000L
        issue(newInvoice(partner), partner).body!!["data"]["number"].asText() shouldBe "2000000000"
        issue(newInvoice(partner), partner).body!!["data"]["number"].asText() shouldBe "2000000001"
        get("settings", partner).body!!["seriesStarted"].asBoolean() shouldBe true
        put("settings", partner, mapOf("firstInvoiceNumber" to 5)).code shouldBe "series_started"
        put("settings", partner, mapOf("firstInvoiceNumber" to 2_000_000_000L, "overdueDays" to 3)).status shouldBe 200
        put("settings", partner, mapOf("firstInvoiceNumber" to 0)).code shouldBe "validation_failed"
    }

    private fun deactivation(who: Member): Event {
        val off =
            MemberDeactivated(
                UUID.randomUUID(),
                FIXED_INSTANT,
                UUID.fromString(who.firm),
                UUID.randomUUID(),
                UUID.randomUUID(),
                UUID.fromString(who.sub),
                null,
            )
        return Event(FirmEvents.MEMBER_DEACTIVATED, json.writeValueAsBytes(off), off.eventId.toString(), 1)
    }
}
