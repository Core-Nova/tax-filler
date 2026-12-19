package bg.taxfiller.billing

import bg.taxfiller.messaging.BillingEvents
import io.kotest.matchers.collections.shouldContainExactly
import io.kotest.matchers.collections.shouldContainExactlyInAnyOrder
import io.kotest.matchers.shouldBe
import io.kotest.matchers.string.shouldStartWith
import org.junit.jupiter.api.Test
import org.springframework.http.MediaType
import org.springframework.test.web.servlet.post
import java.time.Duration
import java.time.Instant
import java.util.UUID

/** The portal's invoices and checkout, and the payment provider's webhook. */
class PortalAndWebhookTest : BillingTestBase() {
    private fun checkout(
        invoice: Answer,
        who: Member,
    ): Answer = post("portal/invoices/${invoice.id}/checkout", who, emptyMap<String, Any>())

    private fun checkoutIdOf(link: Answer): String = link.body!!["checkoutUrl"].asText().substringAfterLast('/')

    @Test
    fun `a contact sees the issued invoices of their client group and its entities, never drafts or others'`() {
        val firm = newFirm()
        val partner = partner(firm)
        val client = someone()
        val entity = UUID.randomUUID()
        val contact = contact(firm, client)
        val draft = newInvoice(partner, client)
        val issued = issue(newInvoice(partner, client), partner)
        val other = issue(newInvoice(partner), partner)
        val list = get("portal/invoices", contact)
        list.status shouldBe 200
        list.body!!["items"].map { it["id"].asText() } shouldContainExactly listOf(issued.id)
        list.body!!["items"][0]["actions"].size() shouldBe 0
        list.body!!["items"][0]["links"]["self"].asText() shouldBe "/v1/portal/invoices/${issued.id}"
        val one = get("portal/invoices/${issued.id}", contact)
        one.status shouldBe 200
        one.etag shouldBe "\"${issued.version}\""
        get("portal/invoices/${draft.id}", contact).status shouldBe 404
        get("portal/invoices/${other.id}", contact).status shouldBe 404
        get("portal/invoices/${issued.id}", contact(newFirm(), client)).status shouldBe 404
        val narrow = contact(firm, client, entityIds = listOf(entity))
        val elsewhere =
            create(
                "invoices",
                partner,
                mapOf("clientId" to client, "entityId" to someone(), "period" to "2026-11", "lines" to listOf(line())),
            )
        val theirs =
            create(
                "invoices",
                partner,
                mapOf("clientId" to client, "entityId" to entity.toString(), "period" to "2026-11", "lines" to listOf(line())),
            )
        val elsewhereIssued = issue(elsewhere, partner)
        val theirsIssued = issue(theirs, partner)
        get("portal/invoices", narrow).body!!["items"].map { it["id"].asText() } shouldContainExactlyInAnyOrder
            listOf(issued.id, theirsIssued.id)
        get("portal/invoices/${elsewhereIssued.id}", narrow).status shouldBe 404
        get("portal/invoices/${elsewhereIssued.id}", contact).status shouldBe 200
    }

    @Test
    fun `a firm member has no portal routes, a contact pages through their invoices`() {
        val firm = newFirm()
        val partner = partner(firm)
        val client = someone()
        val contact = contact(firm, client)
        val first = issue(newInvoice(partner, client), partner)
        val second = issue(newInvoice(partner, client), partner)
        get("portal/invoices", partner).code shouldBe "permission_missing"
        get("portal/invoices/${first.id}", partner).code shouldBe "permission_missing"
        val page = get("portal/invoices?limit=1", contact).body!!
        page["items"][0]["id"].asText() shouldBe second.id
        get("portal/invoices?limit=1&cursor=${page["nextCursor"].asText()}", contact).body!!["items"][0]["id"].asText() shouldBe first.id
        get("portal/invoices", contact(firm, someone())).body!!["items"].size() shouldBe 0
    }

    @Test
    fun `a contact with the pay right gets the provider's page for what is open, again within the window`() {
        val firm = newFirm()
        val partner = partner(firm)
        val client = someone()
        val payer = contact(firm, client, listOf("pay"))
        val reader = contact(firm, client)
        val issued = issue(newInvoice(partner, client), partner)
        checkout(issued, reader).code shouldBe "permission_missing"
        val link = checkout(issued, payer)
        link.status shouldBe 200
        link.body!!["amount"]["amount"].asText() shouldBe "120.00"
        link.body!!["amount"]["currency"].asText() shouldBe "EUR"
        link.body!!["checkoutUrl"].asText() shouldStartWith "https://pay.taxfiller.localhost/checkout/"
        checkout(issued, payer).body!!["checkoutUrl"].asText() shouldBe link.body!!["checkoutUrl"].asText()
        val part = pay(issued, partner, "20.00")
        val rest = checkout(issued, payer)
        rest.body!!["amount"]["amount"].asText() shouldBe "100.00"
        (rest.body!!["checkoutUrl"].asText() == link.body!!["checkoutUrl"].asText()) shouldBe false
        pay(part, partner, "100.00").body!!["status"]["key"].asText() shouldBe "paid"
        checkout(issued, payer).code shouldBe "transition_not_allowed"
        checkout(newInvoice(partner, client), payer).status shouldBe 404
    }

    @Test
    fun `a signed payment notice pays the invoice once, as the system, and the event names no amount`() {
        val firm = newFirm()
        val partner = partner(firm)
        val client = someone()
        val payer = contact(firm, client, listOf("pay"))
        val issued = issue(newInvoice(partner, client), partner)
        val checkoutId = checkoutIdOf(checkout(issued, payer))
        val notice = succeeded(checkoutId, "120.00")
        webhook(notice).status shouldBe 204
        webhook(notice).status shouldBe 204
        val paid = get("invoices/${issued.id}", partner).body!!
        paid["status"]["key"].asText() shouldBe "paid"
        paid["data"]["paid"]["amount"].asText() shouldBe "120.00"
        val payments = get("payments?invoice=${issued.id}", partner).body!!["items"]
        payments.size() shouldBe 1
        payments[0]["source"].asText() shouldBe "provider"
        payments[0]["method"].asText() shouldBe "card"
        payments[0]["recordedBy"].asText() shouldBe "system"
        payments[0]["reference"].asText() shouldBe "fake_$checkoutId"
        get("invoices/${issued.id}/history", partner).body!!["items"][0]["actorId"].asText() shouldBe "system"
        val event = outboxWhere(BillingEvents.FIRM_INVOICE_PAID, "invoiceId", issued.id).single()
        event.has("actorId") shouldBe false
        // whole values only: "120" turns up inside a random id now and then
        event.map { it.asText() }.none { it.matches(Regex("120([.,]00?)?")) } shouldBe true
        listOf("amount", "paid", "total").none(event::has) shouldBe true
        webhook(succeeded(checkoutId, "5.00")).status shouldBe 204
        get("payments?invoice=${issued.id}", partner).body!!["items"].size() shouldBe 2
        get("invoices/${issued.id}", partner).body!!["status"]["key"].asText() shouldBe "paid"
    }

    @Test
    fun `other provider events are taken and ignored`() {
        val firm = newFirm()
        val partner = partner(firm)
        val client = someone()
        val issued = issue(newInvoice(partner, client), partner)
        val checkoutId = checkoutIdOf(checkout(issued, contact(firm, client, listOf("pay"))))
        webhook(succeeded(checkoutId, "120.00") + ("type" to "payment.failed")).status shouldBe 204
        get("invoices/${issued.id}", partner).body!!["status"]["key"].asText() shouldBe "issued"
    }

    @Test
    fun `the webhook refuses unsigned, stale, unknown and oversized calls before reading them`() {
        val firm = newFirm()
        val partner = partner(firm)
        val client = someone()
        val issued = issue(newInvoice(partner, client), partner)
        val checkoutId = checkoutIdOf(checkout(issued, contact(firm, client, listOf("pay"))))
        webhook(succeeded(checkoutId, "120.00"), secret = "another-secret").code shouldBe "invalid_signature"
        // test-quality: allow-clock the signature age is judged against the real time
        webhook(succeeded(checkoutId, "120.00"), at = Instant.now().minus(Duration.ofMinutes(10))).code shouldBe "invalid_signature"
        webhook(succeeded(checkoutId, "120.00"), provider = "other").status shouldBe 404
        webhook(succeeded(someone(), "120.00")).status shouldBe 404
        webhook(mapOf("eventId" to someone())).code shouldBe "validation_failed"
        webhook(mapOf("padding" to "x".repeat(70_000))).code shouldBe "payload_too_large"
        val unsigned =
            mvc
                .post("/v1/webhooks/payments/fake") {
                    contentType = MediaType.APPLICATION_JSON
                    content = json.writeValueAsString(succeeded(checkoutId, "120.00"))
                }.andReturn()
                .response
        read(unsigned).code shouldBe "invalid_signature"
        get("invoices/${issued.id}", partner).body!!["status"]["key"].asText() shouldBe "issued"
    }

    private fun line(): Map<String, Any> = mapOf("description" to "Monthly bookkeeping", "unitPrice" to "100.00")
}
