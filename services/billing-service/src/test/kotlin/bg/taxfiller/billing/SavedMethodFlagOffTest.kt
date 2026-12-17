package bg.taxfiller.billing

import bg.taxfiller.billing.service.DirectDebitSweepService
import io.kotest.matchers.shouldBe
import org.junit.jupiter.api.Test
import org.springframework.beans.factory.annotation.Autowired
import org.springframework.boot.test.autoconfigure.web.servlet.AutoConfigureMockMvc
import org.springframework.boot.test.context.SpringBootTest
import org.springframework.context.annotation.Import

/** `firm.billing` on, `billing.saved_methods` and `billing.direct_debit` at their registry default (off): AF40 is not there. */
@SpringBootTest(properties = [CONSUMERS_OFF, RELAY_OFF, SWEEP_OFF, WEBHOOK_SECRET_ON, BILLING_ONLY])
@AutoConfigureMockMvc
@Import(TestBeans::class)
class SavedMethodFlagOffTest : BillingTestBase() {
    @Autowired lateinit var sweep: DirectDebitSweepService

    @Test
    fun `with the flags off no method is saved, listed or charged and the sweep skips the firm`() {
        val firm = newFirm()
        val partner = partner(firm)
        val client = someone()
        val payer = contact(firm, client, listOf("pay"))
        get("portal/payment-methods", payer).status shouldBe 404
        post("portal/payment-methods", payer, mapOf("clientId" to client, "kind" to "card")).status shouldBe 404
        post("portal/payment-methods", payer, mapOf("clientId" to client, "kind" to "direct_debit")).status shouldBe 404
        val issued = issue(newInvoice(partner, client), partner)
        create("portal/invoices/${issued.id}/charges", payer, mapOf("paymentMethodId" to someone())).status shouldBe 404
        sweep.runOnce(500) shouldBe 0
        get("portal/invoices/${issued.id}", payer).status shouldBe 200
    }
}
