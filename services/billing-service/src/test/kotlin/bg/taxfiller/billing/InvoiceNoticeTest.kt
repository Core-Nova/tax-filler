package bg.taxfiller.billing

import bg.taxfiller.messaging.NotifyContract
import io.kotest.matchers.collections.shouldContainExactly
import io.kotest.matchers.collections.shouldHaveSize
import io.kotest.matchers.shouldBe
import io.kotest.matchers.string.shouldNotContain
import org.junit.jupiter.api.Test
import org.springframework.boot.test.autoconfigure.web.servlet.AutoConfigureMockMvc
import org.springframework.boot.test.context.SpringBootTest
import org.springframework.context.annotation.Import

private const val NOTICE_ON = "taxfiller.billing.flags.enabled=firm.billing,billing.invoice_notice"
private const val KEY = "billing.invoice.issued"

/** AF61: `billing.invoice.issued` goes to the contacts with `pay` when an invoice is issued, once, ids only. */
@SpringBootTest(properties = [CONSUMERS_OFF, RELAY_OFF, SWEEP_OFF, WEBHOOK_SECRET_ON, NOTICE_ON])
@AutoConfigureMockMvc
@Import(TestBeans::class)
class InvoiceNoticeTest : BillingTestBase() {
    private fun notices(invoiceId: String) =
        outboxWhere(NotifyContract.REQUESTED, "eventKey", KEY).filter {
            it["refs"]["invoiceId"].asText() ==
                invoiceId
        }

    @Test
    fun `issuing notifies only the contacts with pay, audience contact, ids only, once`() {
        val firm = newFirm()
        val partner = partner(firm)
        val client = someone()
        val payer = contact(firm, client, listOf("pay"))
        contact(firm, client, listOf("read"))
        contact(firm, someone(), listOf("pay"))
        val draft = newInvoice(partner, client)
        notices(draft.id) shouldHaveSize 0
        val issued = issue(draft, partner)
        val sent = notices(issued.id).single()
        sent["recipientIds"].map { it.asText() } shouldContainExactly listOf(payer.sub)
        sent["recipientAudience"].asText() shouldBe "contact"
        sent["refs"]["clientId"].asText() shouldBe client
        sent["actorId"].asText() shouldBe partner.sub
        sent.toString() shouldNotContain "100.00"
        sent.toString() shouldNotContain "Monthly bookkeeping"
        move("invoices/${issued.id}", partner, issued.ifMatch(), "issued").code shouldBe "transition_not_allowed"
        notices(issued.id) shouldHaveSize 1
    }

    @Test
    fun `nothing is sent when no contact holds pay, and a credit note sends none`() {
        val firm = newFirm()
        val partner = partner(firm)
        val client = someone()
        contact(firm, client, listOf("read"))
        val issued = issue(newInvoice(partner, client), partner)
        notices(issued.id) shouldHaveSize 0
        contact(firm, client, listOf("pay"))
        val second = issue(newInvoice(partner, client), partner)
        move("invoices/${second.id}", partner, second.ifMatch(), "credited", mapOf("reason" to "Wrong period")).status shouldBe 200
        outboxWhere(NotifyContract.REQUESTED, "eventKey", KEY).count { it["refs"]["invoiceId"].asText() == second.id } shouldBe 1
    }
}

/** `billing.invoice_notice` at its registry default (off): issuing works as before and sends no notice. */
@SpringBootTest(properties = [CONSUMERS_OFF, RELAY_OFF, SWEEP_OFF, WEBHOOK_SECRET_ON, BILLING_ONLY])
@AutoConfigureMockMvc
@Import(TestBeans::class)
class InvoiceNoticeFlagOffTest : BillingTestBase() {
    @Test
    fun `with the flag off the invoice is issued and no notice is sent`() {
        val firm = newFirm()
        val partner = partner(firm)
        val client = someone()
        contact(firm, client, listOf("pay"))
        val issued = issue(newInvoice(partner, client), partner)
        issued.body!!["status"]["key"].asText() shouldBe "issued"
        outboxWhere(NotifyContract.REQUESTED, "eventKey", KEY).count { it["refs"]["invoiceId"].asText() == issued.id } shouldBe 0
    }
}
