package bg.taxfiller.billing

import io.kotest.matchers.collections.shouldContainExactly
import io.kotest.matchers.shouldBe
import org.junit.jupiter.api.Test

/**
 * AX10 leftover: refunds of payments the provider took for a firm invoice, through the provider port (the fake
 * provider takes every refund). Only money the invoice no longer needs goes back: every payment of a credited invoice,
 * else what was paid above its total; per payment at most what it was. Synthetic data only: random UUIDs and made-up texts.
 */
class PaymentRefundTest : BillingTestBase() {
    /** An issued invoice of 120.00 EUR with a checkout a contact opened for it; answers the invoice and the checkout id. */
    private fun withCheckout(partner: Member): Pair<Answer, String> {
        val client = someone()
        val payer = contact(partner.firm, client, listOf("pay"))
        val issued = issue(newInvoice(partner, client), partner)
        val link = post("portal/invoices/${issued.id}/checkout", payer, emptyMap<String, Any>())
        link.status shouldBe 200
        return issued to link.body!!["checkoutUrl"].asText().substringAfterLast('/')
    }

    /** An issued invoice of 120.00 EUR paid in full through the provider's checkout by a contact; answers it. */
    private fun paidOnline(partner: Member): Answer {
        val (issued, checkoutId) = withCheckout(partner)
        webhook(succeeded(checkoutId, "120.00")).status shouldBe 204
        return get("invoices/${issued.id}", partner).also { it.body!!["status"]["key"].asText() shouldBe "paid" }
    }

    /** An invoice credited while its checkout was open, then paid on that checkout: the payment is only kept. */
    private fun creditedThenPaid(partner: Member): Answer {
        val (issued, checkoutId) = withCheckout(partner)
        credit(issued, partner)
        webhook(succeeded(checkoutId, "120.00")).status shouldBe 204
        return get("invoices/${issued.id}", partner).also { it.body!!["status"]["key"].asText() shouldBe "credited" }
    }

    private fun paymentOf(
        invoice: Answer,
        who: Member,
    ): String =
        get("payments?invoice=${invoice.id}", who)
            .body!!["items"]
            .single()["id"]
            .asText()

    private fun refund(
        invoice: Answer,
        who: Member,
        paymentId: String,
        amount: String,
        key: String = someone(),
    ): Answer = refundIn(invoice, who, ask(paymentId, amount, "EUR"), key)

    private fun ask(
        paymentId: String,
        amount: String,
        currency: String,
    ) = mapOf("paymentId" to paymentId, "amount" to mapOf("amount" to amount, "currency" to currency))

    private fun refundIn(
        invoice: Answer,
        who: Member,
        body: Map<String, Any>,
        key: String = someone(),
    ): Answer = create("invoices/${invoice.id}/refunds", who, body, key)

    private fun credit(
        invoice: Answer,
        who: Member,
    ): Answer =
        move("invoices/${invoice.id}", who, invoice.ifMatch(), "credited", mapOf("reason" to "Example reason")).also {
            it.status shouldBe 200
        }

    @Test
    fun `a credited invoice's provider payment goes back in parts up to what it was, once per key`() {
        val partner = partner(newFirm())
        val credited = creditedThenPaid(partner)
        val payment = paymentOf(credited, partner)

        val key = someone()
        val first = refund(credited, partner, payment, "50", key)
        first.status shouldBe 201
        first.body!!["status"].asText() shouldBe "succeeded"
        first.body!!["amount"]["amount"].asText() shouldBe "50.00"
        first.body!!["amount"]["currency"].asText() shouldBe "EUR"
        first.body!!["providerRef"].asText() shouldBe "fake_refund_$key"
        first.body!!["requestedBy"].asText() shouldBe partner.sub
        refund(credited, partner, payment, "50", key).id shouldBe first.id
        refund(credited, partner, payment, "60", key).code shouldBe "idempotency_key_reused"

        val tooMuch = refund(credited, partner, payment, "70.01")
        tooMuch.status shouldBe 422
        tooMuch.code shouldBe "refund_too_high"
        tooMuch.body!!["refundable"].asText() shouldBe "70.00"
        refund(credited, partner, payment, "70.00").body!!["status"].asText() shouldBe "succeeded"
        refund(credited, partner, payment, "0.01").body!!["refundable"].asText() shouldBe "0.00"

        val listed = get("invoices/${credited.id}/refunds", partner).body!!["items"].map { it["amount"]["amount"].asText() }
        listed shouldContainExactly listOf("70.00", "50.00")
        get("invoices/${credited.id}", partner).body!!["status"]["key"].asText() shouldBe "credited"
        get("invoices/${credited.id}/history", partner)
            .body!!["items"]
            .mapNotNull { it["note"]?.asText() }
            .filter { it.startsWith("refund") } shouldContainExactly listOf("refund", "refund")
    }

    @Test
    fun `a paid invoice keeps its payment unless more than the total came in`() {
        val partner = partner(newFirm())
        val paid = paidOnline(partner)
        val first = paymentOf(paid, partner)
        refund(paid, partner, first, "1.00").body!!["refundable"].asText() shouldBe "0.00"

        // a second checkout paid after the invoice closed: kept, and that much may go back
        val client = get("invoices/${paid.id}", partner).body!!["data"]["clientId"].asText()
        val late = someone()
        jdbcCheckout(partner.firm, paid.id, client, late)
        webhook(succeeded(late, "30.00")).status shouldBe 204
        val extra =
            get("payments?invoice=${paid.id}", partner).body!!["items"].map { it["id"].asText() }.single { it != first }
        refund(paid, partner, extra, "30.01").body!!["refundable"].asText() shouldBe "30.00"
        refund(paid, partner, extra, "30.00").body!!["status"].asText() shouldBe "succeeded"
        get("invoices/${paid.id}", partner).body!!["status"]["key"].asText() shouldBe "paid"
    }

    @Test
    fun `only provider payments, in the invoice's currency, by a partner, in the caller's firm`() {
        val firm = newFirm()
        val partner = partner(firm)
        val issued = issue(newInvoice(partner), partner)
        pay(issued, partner, "20.00").status shouldBe 201
        val byHand = get("invoices/${issued.id}", partner)
        val credited = credit(byHand, partner)
        refund(credited, partner, paymentOf(credited, partner), "10.00").code shouldBe "not_provider_payment"

        val online = creditedThenPaid(partner)
        val payment = paymentOf(online, partner)
        refundIn(online, partner, ask(payment, "10.00", "BGN")).status shouldBe 400
        refund(online, partner, payment, "0").status shouldBe 400
        refund(online, partner, someone(), "10.00").status shouldBe 400
        refund(online, accountant(firm), payment, "10.00").status shouldBe 403
        refund(online, partner(newFirm()), payment, "10.00").status shouldBe 404
        get("invoices/${online.id}/refunds", partner(newFirm())).status shouldBe 404
        get("invoices/${online.id}/refunds", accountant(firm)).body!!["items"].size() shouldBe 0
    }

    /** An open checkout of [invoiceId] for 30.00 EUR, written as the portal would have opened it before the invoice closed. */
    private fun jdbcCheckout(
        firm: String,
        invoiceId: String,
        client: String,
        checkoutId: String,
    ) {
        inFirm(firm) {
            jdbc
                .sql(
                    "insert into checkout_session (id, firm_id, invoice_id, client_id, provider, provider_ref, amount, currency, " +
                        "checkout_url, status, opened_by, created_at) values (?::uuid, ?::uuid, ?::uuid, ?::uuid, 'fake', ?, 30.00, " +
                        "'EUR', 'https://pay.taxfiller.localhost/checkout/x', 'open', 'someone', now())",
                ).params(checkoutId, firm, invoiceId, client, "fake_$checkoutId")
                .update()
        }
    }
}
