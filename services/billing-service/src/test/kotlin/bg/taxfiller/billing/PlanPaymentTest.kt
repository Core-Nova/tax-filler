package bg.taxfiller.billing

import bg.taxfiller.billing.client.SandboxPaymentProvider
import bg.taxfiller.billing.service.SandboxNoticeDelivery
import io.kotest.matchers.shouldBe
import io.kotest.matchers.shouldNotBe
import io.kotest.matchers.string.shouldContain
import io.kotest.matchers.string.shouldStartWith
import org.junit.jupiter.api.BeforeEach
import org.junit.jupiter.api.Test
import org.springframework.beans.factory.annotation.Autowired
import org.springframework.boot.test.autoconfigure.web.servlet.AutoConfigureMockMvc
import org.springframework.boot.test.context.SpringBootTest
import org.springframework.context.annotation.Import
import org.springframework.test.web.servlet.get
import org.springframework.test.web.servlet.post
import java.util.UUID

private const val PLAN_PAYMENTS_SANDBOX = "taxfiller.billing.plans.payment-provider=sandbox"
private const val SANDBOX_MANUAL = "taxfiller.billing.payments.sandbox-auto-deliver=false"
private const val RETURN_URL = "taxfiller.billing.plans.return-url=http://localhost:8082/account"
private const val SANDBOX_PAGES = "taxfiller.billing.payments.sandbox-pages=true"

/**
 * V31: paying for a person's plan through the sandbox provider's checkout (a provider's test mode; card data never
 * reaches the service), and paying a refund back through the same provider. Firm payments stay on the fake provider,
 * so both providers are known. Synthetic data only: the made-up test plan (30.00 EUR, 300 days) and random UUIDs.
 */
@SpringBootTest(
    properties = [
        CONSUMERS_OFF, RELAY_OFF, SWEEP_OFF, WITHDRAWAL_ONLY, WEBHOOK_SECRET_ON, PLAN_PAYMENTS_SANDBOX, SANDBOX_MANUAL, RETURN_URL,
        SANDBOX_PAGES, TEST_PLAN_PRICE, TEST_PLAN_TERM, TEST_PLAN_CURRENCY, TEST_PLAN_TERMS,
        TEST_PLAN_TEXTS, TEST_TRADER,
    ],
)
@AutoConfigureMockMvc
@Import(TestBeans::class)
class PlanPaymentTest : BillingTestBase() {
    @Autowired lateinit var sandbox: SandboxPaymentProvider

    @Autowired lateinit var delivery: SandboxNoticeDelivery

    @BeforeEach
    fun emptyQueue() {
        delivery.deliverPending()
    }

    private fun person(): Member {
        val sub = someone()
        return Member(sub, "", tokens.user(sub))
    }

    private fun buy(
        who: Member,
        early: Boolean = false,
    ): Answer {
        val body = mutableMapOf<String, Any>("planKey" to "test-plan")
        if (early) {
            body["expressRequest"] = mapOf("textVersion" to "2026-12")
            body["withdrawalAcknowledgement"] = mapOf("textVersion" to "2026-12")
        }
        return create("plan-purchases", who, body).also { it.status shouldBe 201 }
    }

    private fun checkout(
        who: Member,
        id: String,
    ): Answer = post("plan-purchases/$id/checkout", who, emptyMap<String, Any>())

    private fun withdraw(
        who: Member,
        id: String,
    ): Answer = post("plan-purchases/$id/withdrawal", who, WITHDRAWAL_STATEMENT)

    private fun purchase(
        who: Member,
        id: String,
    ) = get("plan-purchases", who).body!!["items"].single { it["id"].asText() == id }

    /** Pays the open checkout of [link] on the sandbox's page and delivers its signed notice. */
    private fun payOnSandbox(link: Answer) {
        val checkoutId = UUID.fromString(link.body!!["checkoutUrl"].asText().substringAfterLast('/'))
        sandbox.checkout(checkoutId)!!.returnUrl shouldBe "http://localhost:8082/account"
        sandbox.completeCheckout(checkoutId)
        delivery.deliverPending() shouldBe 1
    }

    @Test
    fun `a purchase is due until the sandbox's signed notice says it was paid, and its checkout is handed out again`() {
        val who = person()
        get("plans", who).body!!["takesPayment"].asBoolean() shouldBe true
        val bought = buy(who)
        bought.body!!["payment"]["status"].asText() shouldBe "due"
        val link = checkout(who, bought.id)
        link.status shouldBe 200
        link.body!!["amount"]["amount"].asText() shouldBe "30.00"
        link.body!!["amount"]["currency"].asText() shouldBe "EUR"
        link.body!!["checkoutUrl"].asText() shouldStartWith "https://pay.taxfiller.localhost/checkout/"
        checkout(who, bought.id).body!!["checkoutUrl"].asText() shouldBe link.body!!["checkoutUrl"].asText()

        payOnSandbox(link)
        val paid = purchase(who, bought.id)
        paid["payment"]["status"].asText() shouldBe "paid"
        paid["payment"]["paidAt"].isTextual shouldBe true
        checkout(who, bought.id).code shouldBe "payment_not_due"
        checkout(person(), bought.id).status shouldBe 404
    }

    @Test
    fun `withdrawing from a paid plan pays the whole price back through the provider at once`() {
        val who = person()
        val bought = buy(who)
        payOnSandbox(checkout(who, bought.id))
        val withdrawn = withdraw(who, bought.id)
        withdrawn.status shouldBe 200
        val withdrawal = withdrawn.body!!["withdrawal"]
        withdrawal["refund"]["amount"].asText() shouldBe "30.00"
        withdrawal["refundStatus"].asText() shouldBe "paid"
        withdrawal["refundPaidAt"].isTextual shouldBe true
        inFirm(who.sub) {
            jdbc
                .sql("select refund_reference || ' ' || refund_settled_by from plan_purchase where id = ?::uuid")
                .param(bought.id)
                .query(String::class.java)
                .single()
        } shouldBe "sandbox_refund_${UUID.nameUUIDFromBytes("plan-refund:${bought.id}".toByteArray())} provider:sandbox"
    }

    @Test
    fun `ending a paid contract pays the unused part back through the provider, once (V42)`() {
        val who = person()
        val bought = buy(who, early = true)
        payOnSandbox(checkout(who, bought.id))
        val ended = post("plan-purchases/${bought.id}/termination", who, emptyMap<String, Any>()).body!!
        ended["ending"]["refund"]["amount"].asText() shouldBe "30.00"
        ended["ending"]["refundStatus"].asText() shouldBe "paid"
        post("plan-purchases/${bought.id}/termination", who, emptyMap<String, Any>()).body shouldBe ended
    }

    @Test
    fun `a contract ended before it was paid refunds nothing, and a payment that still arrives goes back in full (V42)`() {
        val who = person()
        val bought = buy(who)
        val link = checkout(who, bought.id)
        val ended = post("plan-purchases/${bought.id}/termination", who, emptyMap<String, Any>()).body!!
        ended["ending"]["refund"]["amount"].asText() shouldBe "0.00"
        checkout(who, bought.id).code shouldBe "payment_not_due"
        payOnSandbox(link)
        purchase(who, bought.id)["ending"].let {
            it["refund"]["amount"].asText() shouldBe "30.00"
            it["refundStatus"].asText() shouldBe "paid"
        }
    }

    @Test
    fun `after an early start the refund of a paid plan is the price less what was served, paid through the provider`() {
        val who = person()
        val bought = buy(who, early = true)
        payOnSandbox(checkout(who, bought.id))
        val withdrawal = withdraw(who, bought.id).body!!["withdrawal"]
        // seconds of a 300-day term served: the price less them, half up to cents
        withdrawal["refund"]["amount"].asText() shouldBe "30.00"
        withdrawal["refundStatus"].asText() shouldBe "paid"
    }

    @Test
    fun `withdrawing before paying refunds nothing, and a payment arriving later goes back in full`() {
        val who = person()
        val bought = buy(who)
        val link = checkout(who, bought.id)
        val withdrawn = withdraw(who, bought.id).body!!
        withdrawn["withdrawal"]["refund"]["amount"].asText() shouldBe "0.00"
        withdrawn["withdrawal"].has("refundStatus") shouldBe false
        checkout(who, bought.id).code shouldBe "payment_not_due"

        payOnSandbox(link)
        val after = purchase(who, bought.id)
        after["payment"]["status"].asText() shouldBe "paid"
        after["withdrawal"]["refund"]["amount"].asText() shouldBe "30.00"
        after["withdrawal"]["refundStatus"].asText() shouldBe "paid"
    }

    @Test
    fun `a notice for a plan checkout is taken once, with the checkout's amount only`() {
        val who = person()
        val bought = buy(who)
        val checkoutId = checkout(who, bought.id).body!!["checkoutUrl"].asText().substringAfterLast('/')
        val wrong = succeeded(checkoutId, "29.99")
        webhook(wrong, provider = "sandbox").status shouldBe 400
        purchase(who, bought.id)["payment"]["status"].asText() shouldBe "due"
        // the fake provider is known too (firm payments), but this checkout is the sandbox's
        webhook(succeeded(checkoutId, "30.00"), provider = "fake").status shouldBe 404
        val notice = succeeded(checkoutId, "30.00")
        webhook(notice, provider = "sandbox").status shouldBe 204
        webhook(notice, provider = "sandbox").status shouldBe 204
        purchase(who, bought.id)["payment"]["status"].asText() shouldBe "paid"
        webhook(succeeded(UUID.randomUUID().toString(), "30.00"), provider = "sandbox").status shouldBe 404
    }

    @Test
    fun `a refund to a provider that refuses it is failed and waits for staff`() {
        val who = person()
        val bought = buy(who)
        payOnSandbox(checkout(who, bought.id))
        // a payment reference the sandbox never gave out: it refuses the refund
        inFirm(who.sub) {
            jdbc
                .sql("update plan_purchase set payment_ref = 'other_provider_payment' where id = ?::uuid")
                .param(bought.id)
                .update()
        }
        val withdrawal = withdraw(who, bought.id).body!!["withdrawal"]
        withdrawal["refundStatus"].asText() shouldBe "failed"
        withdrawal["refundPaidAt"] shouldBe null
        withdrawal["refund"]["amount"].asText() shouldNotBe "0.00"
    }

    @Test
    fun `the sandbox's own checkout page shows the price, pays without a token and sends the person back`() {
        val who = person()
        val bought = buy(who)
        val checkoutId = checkout(who, bought.id).body!!["checkoutUrl"].asText().substringAfterLast('/')
        val page = mvc.get("/v1/sandbox/checkout/$checkoutId").andReturn().response
        page.status shouldBe 200
        page.contentType!! shouldStartWith "text/html"
        page.getContentAsString(Charsets.UTF_8) shouldContain "30.00 EUR"
        val cancelled = mvc.post("/v1/sandbox/checkout/$checkoutId/cancel").andReturn().response
        cancelled.status shouldBe 303
        cancelled.getHeader("Location") shouldBe "http://localhost:8082/account?payment=cancelled"
        purchase(who, bought.id)["payment"]["status"].asText() shouldBe "due"
        val paid = mvc.post("/v1/sandbox/checkout/$checkoutId/pay").andReturn().response
        paid.status shouldBe 303
        paid.getHeader("Location") shouldBe "http://localhost:8082/account?payment=paid"
        purchase(who, bought.id)["payment"]["status"].asText() shouldBe "paid"
        mvc
            .get("/v1/sandbox/checkout/${UUID.randomUUID()}")
            .andReturn()
            .response.status shouldBe 404
    }
}
