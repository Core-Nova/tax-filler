package bg.taxfiller.billing

import bg.taxfiller.messaging.NotifyContract
import io.kotest.matchers.collections.shouldContainExactly
import io.kotest.matchers.shouldBe
import io.kotest.matchers.string.shouldEndWith
import io.kotest.matchers.string.shouldNotContain
import org.junit.jupiter.api.Test

/**
 * Saved cards of a client group and paying invoices with them (AF40): the provider's hosted setup, the signed notices,
 * idempotent charges, failures and removal. Synthetic data only: made-up tokens, last digits and random UUIDs.
 */
class SavedMethodTest : SavedMethodTestBase() {
    @Test
    fun `a card turns active only when the signed notice confirms it, and shows display hints only`() {
        val firm = newFirm()
        val client = someone()
        val payer = contact(firm, client, listOf("pay"))
        val empty = get("portal/payment-methods", payer)
        empty.status shouldBe 200
        empty.body!!["items"].size() shouldBe 0
        empty.body!!["offered"].map { it.asText() } shouldContainExactly listOf("card", "direct_debit")
        val setup = saveMethod(payer, client, "card")
        setup.status shouldBe 201
        val id = setup.body!!["method"]["id"].asText()
        setup.body!!["method"]["status"].asText() shouldBe "pending"
        setup.body!!["setupUrl"].asText() shouldEndWith "/setup/$id"
        get("portal/payment-methods", payer).body!!["items"].size() shouldBe 0
        val token = "tok_${someone().take(8)}"
        val notice = setupSucceeded(id, token)
        webhook(notice).status shouldBe 204
        webhook(notice).status shouldBe 204
        val list = get("portal/payment-methods", payer)
        list.body!!["items"].map { it["id"].asText() } shouldContainExactly listOf(id)
        val card = list.body!!["items"][0]
        listOf(card["brand"].asText(), card["last4"].asText(), card["expMonth"].asInt().toString()) shouldContainExactly
            listOf("visa", "4242", "12")
        list.body!!.toString() shouldNotContain token
        val newer = saveMethod(payer, client, "card").body!!["method"]["id"].asText()
        webhook(setupSucceeded(newer, "tok_second", last4 = "1881")).status shouldBe 204
        get("portal/payment-methods", payer).body!!["items"].map { it["id"].asText() } shouldContainExactly listOf(newer)
        get("portal/payment-methods", contact(firm, someone())).body!!["items"].size() shouldBe 0
    }

    @Test
    fun `only a contact of the group with the pay right saves or removes a method`() {
        val firm = newFirm()
        val client = someone()
        val payer = contact(firm, client, listOf("pay"))
        saveMethod(contact(firm, client), client, "card").code shouldBe "permission_missing"
        saveMethod(partner(firm), client, "card").code shouldBe "permission_missing"
        saveMethod(contact(firm, someone(), listOf("pay")), client, "card").status shouldBe 404
        saveMethod(payer, client, "cheque").code shouldBe "validation_failed"
        get("portal/payment-methods", partner(firm)).code shouldBe "permission_missing"
        val id = activeCard(payer, client)
        delete("portal/payment-methods/$id", contact(firm, client), null).code shouldBe "permission_missing"
        delete("portal/payment-methods/$id", contact(newFirm(), client, listOf("pay")), null).status shouldBe 404
        delete("portal/payment-methods/$id", payer, null).status shouldBe 204
        delete("portal/payment-methods/$id", payer, null).status shouldBe 404
        get("portal/payment-methods", payer).body!!["items"].size() shouldBe 0
    }

    @Test
    fun `paying with a saved card is idempotent, one at a time, and settled by the signed notice`() {
        val firm = newFirm()
        val partner = partner(firm)
        val client = someone()
        val payer = contact(firm, client, listOf("pay"))
        val card = activeCard(payer, client)
        val issued = issue(newInvoice(partner, client), partner)
        val other = issue(newInvoice(partner, client), partner)
        val key = someone()
        val first = charge(issued.id, payer, card, key)
        first.status shouldBe 202
        first.body!!["status"].asText() shouldBe "pending"
        first.body!!["amount"]["amount"].asText() shouldBe "120.00"
        charge(issued.id, payer, card, key).id shouldBe first.id
        charge(issued.id, payer, card).code shouldBe "payment_in_progress"
        charge(other.id, payer, card, key).code shouldBe "idempotency_key_reused"
        charge(issued.id, contact(firm, client), card).code shouldBe "permission_missing"
        get("invoices/${issued.id}", partner).body!!["status"]["key"].asText() shouldBe "issued"
        webhook(chargeNotice(first.id, "charge.succeeded")).status shouldBe 204
        get("invoices/${issued.id}", partner).body!!["status"]["key"].asText() shouldBe "paid"
        val payment = get("payments?invoice=${issued.id}", partner).body!!["items"].single()
        listOf(payment["method"].asText(), payment["source"].asText(), payment["reference"].asText()) shouldContainExactly
            listOf("card", "provider", "fake_charge_${first.id}")
        get("portal/invoices/${issued.id}/attempts", payer).body!!["items"].map { it["status"].asText() } shouldContainExactly
            listOf("succeeded")
        charge(issued.id, payer, card).code shouldBe "transition_not_allowed"
    }

    @Test
    fun `a failed charge leaves the invoice unpaid with the reason, in its history and a notice`() {
        val firm = newFirm()
        val partner = partner(firm)
        val client = someone()
        val payer = contact(firm, client, listOf("pay"))
        val card = activeCard(payer, client)
        val issued = issue(newInvoice(partner, client), partner)
        val attempt = charge(issued.id, payer, card)
        webhook(chargeNotice(attempt.id, "charge.failed", "card_declined")).status shouldBe 204
        get("invoices/${issued.id}", partner).body!!["status"]["key"].asText() shouldBe "issued"
        val failed = get("portal/invoices/${issued.id}/attempts", payer).body!!["items"].single()
        listOf(failed["status"].asText(), failed["failureReason"].asText()) shouldContainExactly listOf("failed", "card_declined")
        get("invoices/${issued.id}/history", partner).body!!["items"][0]["note"].asText() shouldBe "payment_failed:card_declined"
        outboxWhere(NotifyContract.REQUESTED, "eventKey", "billing.invoice.payment_failed")
            .single { it["refs"]["invoiceId"].asText() == issued.id }
            .let { notice ->
                notice["recipientIds"].map { it.asText() } shouldContainExactly listOf(payer.sub)
                notice["recipientAudience"].asText() shouldBe "contact"
            }
        webhook(chargeNotice(attempt.id, "charge.succeeded")).status shouldBe 204
        get("invoices/${issued.id}", partner).body!!["status"]["key"].asText() shouldBe "issued"
        charge(issued.id, payer, card).status shouldBe 202
    }

    @Test
    fun `a removed card, another group's card or a mandate cannot pay`() {
        val firm = newFirm()
        val partner = partner(firm)
        val client = someone()
        val payer = contact(firm, client, listOf("pay"))
        val elsewhere = someone()
        val theirs = activeCard(contact(firm, elsewhere, listOf("pay")), elsewhere)
        val mandate = saveMethod(payer, client, "direct_debit").body!!["method"]["id"].asText()
        webhook(setupSucceeded(mandate, "tok_mandate", mandateReference = "MANDATE-0001")).status shouldBe 204
        val issued = issue(newInvoice(partner, client), partner)
        charge(issued.id, payer, theirs).code shouldBe "method_not_usable"
        charge(issued.id, payer, mandate).code shouldBe "method_not_usable"
        val card = activeCard(payer, client)
        delete("portal/payment-methods/$card", payer, null).status shouldBe 204
        charge(issued.id, payer, card).code shouldBe "method_not_usable"
        charge(issued.id, payer, someone()).code shouldBe "method_not_usable"
    }

    @Test
    fun `setup and charge notices are refused when unsigned, unknown or incomplete`() {
        val firm = newFirm()
        val client = someone()
        val payer = contact(firm, client, listOf("pay"))
        val pending = saveMethod(payer, client, "direct_debit").body!!["method"]["id"].asText()
        webhook(setupSucceeded(pending, "tok_x"), secret = "another-secret").code shouldBe "invalid_signature"
        webhook(setupSucceeded(someone(), "tok_x")).status shouldBe 404
        webhook(chargeNotice(someone(), "charge.succeeded")).status shouldBe 404
        webhook(setupSucceeded(pending, "tok_x")).code shouldBe "validation_failed"
        webhook(setupSucceeded(pending, "tok_x", last4 = "4242424242424242")).code shouldBe "validation_failed"
        webhook(mapOf("eventId" to someone(), "type" to "setup.failed", "setupId" to pending)).status shouldBe 204
        webhook(setupSucceeded(pending, "tok_x", mandateReference = "MANDATE-0002")).status shouldBe 204
        get("portal/payment-methods", payer).body!!["items"].size() shouldBe 0
    }
}
