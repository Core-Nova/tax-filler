package bg.taxfiller.billing

import bg.taxfiller.billing.client.SandboxPaymentProvider
import bg.taxfiller.billing.client.SandboxTokens
import bg.taxfiller.billing.model.OutgoingNotice
import bg.taxfiller.billing.service.DirectDebitSweepService
import bg.taxfiller.billing.service.SandboxNoticeDelivery
import bg.taxfiller.messaging.NotifyContract
import io.kotest.matchers.collections.shouldContainExactly
import io.kotest.matchers.shouldBe
import io.kotest.matchers.string.shouldEndWith
import org.junit.jupiter.api.BeforeEach
import org.junit.jupiter.api.Test
import org.springframework.beans.factory.annotation.Autowired
import org.springframework.http.MediaType
import org.springframework.test.context.TestPropertySource
import org.springframework.test.web.servlet.post
import java.time.Clock
import java.time.ZoneId
import java.util.UUID

/**
 * Paying invoices through the `sandbox` provider (OP14): the provider's test mode inside the service, its outcomes by
 * test token and its own signed notices delivered to the webhook. Success, a decline at once, a customer step, a
 * failure later, replayed and badly signed notices, other firms and contacts without the right. Synthetic data only:
 * the sandbox's test tokens and random UUIDs.
 */
@TestPropertySource(
    properties = ["taxfiller.billing.payments.provider=sandbox", "taxfiller.billing.payments.sandbox-auto-deliver=false"],
)
class SandboxPaymentFlowTest : SavedMethodTestBase() {
    @Autowired lateinit var sandbox: SandboxPaymentProvider

    @Autowired lateinit var delivery: SandboxNoticeDelivery

    @Autowired lateinit var sweep: DirectDebitSweepService

    /** The service's own clock: the webhook's time window and the collection day are measured against it. */
    @Autowired lateinit var clock: Clock

    /** A method of [kind] of [clientId] saved by [who] with the sandbox's test method [token]; its id. */
    private fun sandboxMethod(
        who: Member,
        clientId: String,
        token: String,
        kind: String = "card",
    ): String {
        val setup = saveMethod(who, clientId, kind)
        setup.status shouldBe 201
        val id = setup.body!!["method"]["id"].asText()
        setup.body!!["setupUrl"].asText() shouldEndWith "/setup/$id"
        sandbox.completeSetup(UUID.fromString(id), token)
        delivery.deliverPending() shouldBe 1
        return id
    }

    private fun status(
        invoiceId: String,
        who: Member,
    ): String = get("invoices/$invoiceId", who).body!!["status"]["key"].asText()

    /** Posts a notice exactly as the sandbox signed it (the same bytes, time and signature). */
    private fun post(notice: OutgoingNotice): Int =
        mvc
            .post("/v1/webhooks/payments/${notice.call.provider}") {
                header("X-Signature", notice.call.signature!!)
                header("X-Timestamp", notice.call.timestamp!!)
                contentType = MediaType.APPLICATION_JSON
                content = notice.call.body
            }.andReturn()
            .response.status

    private fun requestedBy(
        firm: String,
        attemptId: String,
    ): String =
        inFirm(firm) {
            jdbc
                .sql("select requested_by from payment_attempt where id = cast(? as uuid)")
                .param(attemptId)
                .query(String::class.java)
                .single()
        }

    /** Each test starts with no sandbox notice waiting (one left by a test that stopped early is delivered first). */
    @BeforeEach
    fun emptyQueue() {
        delivery.deliverPending()
    }

    @Test
    fun `a succeeding card pays the invoice when its signed notice is delivered, once per key`() {
        val firm = newFirm()
        val partner = partner(firm)
        val client = someone()
        val payer = contact(firm, client, listOf("pay"))
        val card = sandboxMethod(payer, client, SandboxTokens.SUCCEEDS)
        get("portal/payment-methods", payer).body!!["items"][0]["last4"].asText() shouldBe "4242"
        val issued = issue(newInvoice(partner, client), partner)
        val key = someone()
        val attempt = charge(issued.id, payer, card, key)
        attempt.status shouldBe 202
        attempt.body!!["status"].asText() shouldBe "pending"
        attempt.body!!["amount"]["amount"].asText() shouldBe "120.00"
        attempt.body!!["amount"]["currency"].asText() shouldBe "EUR"
        charge(issued.id, payer, card, key).id shouldBe attempt.id
        requestedBy(firm, attempt.id) shouldBe payer.sub
        status(issued.id, partner) shouldBe "issued"
        delivery.deliverPending() shouldBe 1
        sandbox.waiting() shouldBe 0
        status(issued.id, partner) shouldBe "paid"
        val payment = get("payments?invoice=${issued.id}", partner).body!!["items"].single()
        listOf(payment["source"].asText(), payment["method"].asText(), payment["reference"].asText()) shouldContainExactly
            listOf("provider", "card", "sandbox_charge_${attempt.id}")
        get("portal/invoices/${issued.id}/attempts", payer).body!!["items"].map { it["status"].asText() } shouldContainExactly
            listOf("succeeded")
    }

    @Test
    fun `a declined card fails at once, leaves the invoice open with the reason and tells the contacts`() {
        val firm = newFirm()
        val partner = partner(firm)
        val client = someone()
        val payer = contact(firm, client, listOf("pay"))
        val card = sandboxMethod(payer, client, SandboxTokens.DECLINED)
        val issued = issue(newInvoice(partner, client), partner)
        val attempt = charge(issued.id, payer, card)
        attempt.status shouldBe 202
        listOf(attempt.body!!["status"].asText(), attempt.body!!["failureReason"].asText()) shouldContainExactly
            listOf("failed", "card_declined")
        sandbox.waiting() shouldBe 0
        status(issued.id, partner) shouldBe "issued"
        get("invoices/${issued.id}/history", partner).body!!["items"][0]["note"].asText() shouldBe "payment_failed:card_declined"
        outboxWhere(NotifyContract.REQUESTED, "eventKey", "billing.invoice.payment_failed")
            .single { it["refs"]["invoiceId"].asText() == issued.id }
            .let { notice ->
                notice["recipientIds"].map { it.asText() } shouldContainExactly listOf(payer.sub)
                notice["recipientAudience"].asText() shouldBe "contact"
            }
        get("payments?invoice=${issued.id}", partner).body!!["items"].size() shouldBe 0
        charge(issued.id, payer, card).body!!["status"].asText() shouldBe "failed"
    }

    @Test
    fun `a card that needs the customer's step waits for it, is open meanwhile and settles after it`() {
        val firm = newFirm()
        val partner = partner(firm)
        val client = someone()
        val payer = contact(firm, client, listOf("pay"))
        val card = sandboxMethod(payer, client, SandboxTokens.NEEDS_ACTION)
        val issued = issue(newInvoice(partner, client), partner)
        val key = someone()
        val attempt = charge(issued.id, payer, card, key)
        attempt.body!!["status"].asText() shouldBe "requires_action"
        val ref = "sandbox_charge_${attempt.id}"
        attempt.body!!["actionUrl"].asText() shouldBe "https://pay.taxfiller.localhost/action/$ref"
        charge(issued.id, payer, card, key).body!!["actionUrl"].asText() shouldBe attempt.body!!["actionUrl"].asText()
        charge(issued.id, payer, card).code shouldBe "payment_in_progress"
        get("portal/invoices/${issued.id}/attempts", payer).body!!["items"][0]["status"].asText() shouldBe "requires_action"
        delivery.deliverPending() shouldBe 0
        sandbox.completeAction(ref, approved = true)
        delivery.deliverPending() shouldBe 1
        status(issued.id, partner) shouldBe "paid"
        val done = get("portal/invoices/${issued.id}/attempts", payer).body!!["items"][0]
        done["status"].asText() shouldBe "succeeded"
        done.has("actionUrl") shouldBe false
    }

    @Test
    fun `a step the customer does not finish fails the attempt and leaves the invoice open`() {
        val firm = newFirm()
        val partner = partner(firm)
        val client = someone()
        val payer = contact(firm, client, listOf("pay"))
        val card = sandboxMethod(payer, client, SandboxTokens.NEEDS_ACTION)
        val issued = issue(newInvoice(partner, client), partner)
        val attempt = charge(issued.id, payer, card)
        sandbox.completeAction("sandbox_charge_${attempt.id}", approved = false)
        delivery.deliverPending() shouldBe 1
        status(issued.id, partner) shouldBe "issued"
        val failed = get("portal/invoices/${issued.id}/attempts", payer).body!!["items"][0]
        listOf(failed["status"].asText(), failed["failureReason"].asText()) shouldContainExactly
            listOf("failed", "authentication_failed")
    }

    @Test
    fun `a charge that fails later is pending first, then failed by its notice`() {
        val firm = newFirm()
        val partner = partner(firm)
        val client = someone()
        val payer = contact(firm, client, listOf("pay"))
        val card = sandboxMethod(payer, client, SandboxTokens.FAILS_LATER)
        val issued = issue(newInvoice(partner, client), partner)
        charge(issued.id, payer, card).body!!["status"].asText() shouldBe "pending"
        delivery.deliverPending() shouldBe 1
        status(issued.id, partner) shouldBe "issued"
        get("invoices/${issued.id}/history", partner).body!!["items"][0]["note"].asText() shouldBe
            "payment_failed:insufficient_funds"
    }

    @Test
    fun `a replayed notice is taken once, an old or badly signed one not at all`() {
        val firm = newFirm()
        val partner = partner(firm)
        val client = someone()
        val payer = contact(firm, client, listOf("pay"))
        val card = sandboxMethod(payer, client, SandboxTokens.SUCCEEDS)
        val issued = issue(newInvoice(partner, client, listOf(mapOf("description" to "Part", "unitPrice" to "50.00"))), partner)
        val attempt = charge(issued.id, payer, card)
        val notice = sandbox.drain(10).single()
        post(notice) shouldBe 204
        post(notice) shouldBe 204
        get("payments?invoice=${issued.id}", partner).body!!["items"].size() shouldBe 1
        val body = json.readTree(notice.call.body)
        val replay = json.convertValue(body, Map::class.java)
        webhook(replay, provider = "sandbox", at = clock.instant().minusSeconds(600)).code shouldBe "invalid_signature"
        webhook(replay, provider = "sandbox", secret = "another-secret").code shouldBe "invalid_signature"
        webhook(chargeNotice(attempt.id, "charge.succeeded"), provider = "fake").status shouldBe 404
        get("payments?invoice=${issued.id}", partner).body!!["items"].size() shouldBe 1
    }

    @Test
    fun `nobody but the group's contacts with the pay right charges or reads an invoice's attempts`() {
        val firm = newFirm()
        val partner = partner(firm)
        val client = someone()
        val payer = contact(firm, client, listOf("pay"))
        val card = sandboxMethod(payer, client, SandboxTokens.SUCCEEDS)
        val issued = issue(newInvoice(partner, client), partner)
        val otherFirm = contact(newFirm(), client, listOf("pay"))
        charge(issued.id, otherFirm, card).status shouldBe 404
        get("portal/invoices/${issued.id}/attempts", otherFirm).status shouldBe 404
        charge(issued.id, contact(firm, someone(), listOf("pay")), card).status shouldBe 404
        charge(issued.id, contact(firm, client), card).code shouldBe "permission_missing"
        charge(issued.id, partner, card).code shouldBe "permission_missing"
        val attempt = charge(issued.id, payer, card)
        attempt.status shouldBe 202
        get("portal/invoices/${issued.id}/attempts", otherFirm).status shouldBe 404
        get("portal/invoices/${issued.id}/attempts", payer).body!!["items"].map { it["id"].asText() } shouldContainExactly
            listOf(attempt.id)
        delivery.deliverPending() shouldBe 1
    }

    @Test
    fun `an unreachable provider fails the attempt and answers 503`() {
        val firm = newFirm()
        val partner = partner(firm)
        val client = someone()
        val payer = contact(firm, client, listOf("pay"))
        val card = sandboxMethod(payer, client, SandboxTokens.UNAVAILABLE)
        val issued = issue(newInvoice(partner, client), partner)
        charge(issued.id, payer, card).code shouldBe "provider_unavailable"
        get("portal/invoices/${issued.id}/attempts", payer).body!!["items"][0]["failureReason"].asText() shouldBe
            "provider_unavailable"
    }

    @Test
    fun `a direct-debit collection declined by the provider fails at once and leaves the invoice open`() {
        val firm = newFirm()
        val partner = partner(firm)
        val client = someone()
        val payer = contact(firm, client, listOf("pay"))
        sandboxMethod(payer, client, SandboxTokens.DECLINED, kind = "direct_debit")
        val issued = issue(newInvoice(partner, client), partner)
        sweep.runOnce(500)
        val scheduled = get("portal/invoices/${issued.id}/attempts", payer).body!!["items"].single()
        scheduled["status"].asText() shouldBe "scheduled"
        inFirm(firm) {
            jdbc
                .sql("update payment_attempt set collect_on = ? where id = cast(? as uuid)")
                .params(java.sql.Date.valueOf(clock.instant().atZone(ZoneId.of("Europe/Sofia")).toLocalDate()), scheduled["id"].asText())
                .update()
        }
        sweep.runOnce(500)
        val failed = get("portal/invoices/${issued.id}/attempts", payer).body!!["items"].single()
        listOf(failed["status"].asText(), failed["failureReason"].asText()) shouldContainExactly listOf("failed", "card_declined")
        status(issued.id, partner) shouldBe "issued"
    }
}
