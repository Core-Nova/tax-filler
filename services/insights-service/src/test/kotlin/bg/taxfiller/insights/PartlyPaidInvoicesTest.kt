package bg.taxfiller.insights

import bg.taxfiller.common.Currency
import bg.taxfiller.common.Money
import bg.taxfiller.insights.event.BillingEventsListener
import bg.taxfiller.messaging.BillingEvents
import bg.taxfiller.messaging.FirmInvoiceEvent
import io.kotest.matchers.shouldBe
import org.junit.jupiter.api.Test
import java.math.BigDecimal
import java.time.Instant
import java.util.UUID

/** AX12: `billing.firm_invoice.partly_paid.v1` keeps a part paid invoice open in the money reports, and never reopens a closed one. */
class PartlyPaidInvoicesTest : InsightsTestBase() {
    private val partlyPaid = BillingEventsListener.PARTLY_PAID_SUBJECT

    private fun send(
        firm: String,
        subject: String,
        invoice: String,
        client: String,
        at: Instant = TEST_NOW,
    ): FirmInvoiceEvent {
        val event =
            FirmInvoiceEvent(UUID.randomUUID(), at, UUID.fromString(firm), null, UUID.fromString(invoice), UUID.fromString(client))
        deliver(subject, event)
        return event
    }

    private fun statusOf(
        firm: String,
        invoice: String,
    ): String? =
        inFirm(firm) {
            jdbc
                .sql("select status from invoice_fact where invoice_id = cast(? as uuid)")
                .param(invoice)
                .query(String::class.java)
                .optional()
                .orElse(null)
        }

    private fun billed(
        invoice: String,
        amount: String,
        currency: Currency,
    ) {
        billing.amounts[UUID.fromString(invoice)] = Money(BigDecimal(amount), currency)
    }

    private fun aging(
        who: Member,
        firm: String,
    ) = read("reports/aging?from=$today&to=$today", who).also { check(it.status == 200) { "aging of $firm: ${it.status}" } }

    @Test
    fun `a part payment marks the invoice partly paid and it stays in the open reports, per currency`() {
        val firm = newFirm()
        val partner = partner(firm)
        val leva = someone()
        val euro = someone()
        val part = someone()
        send(firm, BillingEvents.FIRM_INVOICE_ISSUED, part, leva, TEST_NOW.minusSeconds(60))
        send(firm, partlyPaid, part, leva)
        billed(part, "100.00", Currency.BGN)
        val other = someone()
        send(firm, BillingEvents.FIRM_INVOICE_ISSUED, other, euro)
        billed(other, "40.00", Currency.EUR)
        statusOf(firm, part) shouldBe "partial"
        statusOf(firm, other) shouldBe "issued"
        val totals = aging(partner, firm).body!!["totals"]
        totals["amount.BGN"].asText() shouldBe "100.00"
        totals["amount.EUR"].asText() shouldBe "40.00"
        totals["invoices"].asText() shouldBe "2"
        today(partner).count("invoices.unpaid") shouldBe 2
    }

    @Test
    fun `a further part payment and a replay change nothing, an older one is ignored`() {
        val firm = newFirm()
        val client = someone()
        val invoice = someone()
        send(firm, BillingEvents.FIRM_INVOICE_ISSUED, invoice, client, TEST_NOW.minusSeconds(120))
        val event = send(firm, partlyPaid, invoice, client)
        deliver(partlyPaid, event)
        send(firm, partlyPaid, invoice, client, TEST_NOW.plusSeconds(30))
        statusOf(firm, invoice) shouldBe "partial"
        // the issued event again, older than the part payment: the invoice stays partly paid
        send(firm, BillingEvents.FIRM_INVOICE_ISSUED, invoice, client, TEST_NOW.minusSeconds(120))
        statusOf(firm, invoice) shouldBe "partial"
    }

    @Test
    fun `a part payment that arrives before the issued event still shows the invoice, the issued one does not reopen it`() {
        val firm = newFirm()
        val client = someone()
        val invoice = someone()
        send(firm, partlyPaid, invoice, client)
        statusOf(firm, invoice) shouldBe "partial"
        send(firm, BillingEvents.FIRM_INVOICE_ISSUED, invoice, client, TEST_NOW.minusSeconds(60))
        statusOf(firm, invoice) shouldBe "partial"
    }

    @Test
    fun `a late part payment never reopens a paid or credited invoice, even a newer one`() {
        val firm = newFirm()
        val client = someone()
        val paid = someone()
        val credited = someone()
        send(firm, BillingEvents.FIRM_INVOICE_ISSUED, paid, client, TEST_NOW.minusSeconds(120))
        send(firm, BillingEvents.FIRM_INVOICE_PAID, paid, client, TEST_NOW.minusSeconds(60))
        send(firm, partlyPaid, paid, client, TEST_NOW.minusSeconds(90))
        send(firm, partlyPaid, paid, client, TEST_NOW)
        statusOf(firm, paid) shouldBe "paid"
        send(firm, BillingEvents.FIRM_INVOICE_ISSUED, credited, client, TEST_NOW.minusSeconds(120))
        send(firm, BillingEvents.FIRM_INVOICE_CREDITED, credited, client, TEST_NOW.minusSeconds(60))
        send(firm, partlyPaid, credited, client, TEST_NOW)
        statusOf(firm, credited) shouldBe "credited"
    }

    @Test
    fun `paid, credited and overdue events take over from partly paid, and a part payment leaves overdue alone`() {
        val firm = newFirm()
        val client = someone()
        val toPaid = someone()
        val toOverdue = someone()
        val overdue = someone()
        send(firm, partlyPaid, toPaid, client, TEST_NOW.plusSeconds(10))
        send(firm, BillingEvents.FIRM_INVOICE_PAID, toPaid, client, TEST_NOW)
        statusOf(firm, toPaid) shouldBe "paid"
        send(firm, partlyPaid, toOverdue, client, TEST_NOW.plusSeconds(10))
        send(firm, BillingEvents.FIRM_INVOICE_OVERDUE, toOverdue, client, TEST_NOW)
        statusOf(firm, toOverdue) shouldBe "overdue"
        send(firm, BillingEvents.FIRM_INVOICE_OVERDUE, overdue, client, TEST_NOW)
        send(firm, partlyPaid, overdue, client, TEST_NOW.plusSeconds(10))
        statusOf(firm, overdue) shouldBe "overdue"
    }
}
