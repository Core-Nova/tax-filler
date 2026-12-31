package bg.taxfiller.billing

import bg.taxfiller.billing.event.InvoiceEventSubjects
import bg.taxfiller.messaging.BillingEvents
import bg.taxfiller.messaging.NotifyContract
import io.kotest.matchers.collections.shouldContainExactly
import io.kotest.matchers.shouldBe
import org.junit.jupiter.api.Test

/** Payments recorded by hand, the payments list and payment reminders. */
class PaymentTest : BillingTestBase() {
    private fun invoiceOf(
        who: Member,
        id: String,
    ): Answer = get("invoices/$id", who)

    @Test
    fun `a part payment makes the invoice partial, the rest makes it paid with its event`() {
        val partner = partner(newFirm())
        val issued = issue(newInvoice(partner), partner)
        issued.body!!["data"]["paid"]["amount"].asText() shouldBe "0.00"
        val part = pay(issued, partner, "20.00")
        part.status shouldBe 201
        part.etag shouldBe "\"${issued.version + 1}\""
        part.body!!["status"]["key"].asText() shouldBe "partial"
        part.body!!["data"]["paid"]["amount"].asText() shouldBe "20.00"
        part.body!!["lock"]["reason"].asText() shouldBe "invoice_issued"
        part.body!!["actions"].map { it["key"].asText() } shouldContainExactly listOf("credit")
        outboxWhere(BillingEvents.FIRM_INVOICE_PAID, "invoiceId", issued.id) shouldBe emptyList()
        val rest = pay(part, partner, "100.00")
        rest.body!!["status"]["key"].asText() shouldBe "paid"
        rest.body!!["data"]["paidOn"].isTextual shouldBe true
        rest.body!!["actions"].map { it["key"].asText() } shouldContainExactly listOf("credit")
        historyMoves("invoices/${issued.id}", partner).take(2) shouldContainExactly listOf("paid", "partial")
        val lines = get("invoices/${issued.id}/history", partner).body!!["items"]
        lines[0]["changes"].map { it.asText() } shouldContainExactly listOf("paid", "paidOn")
        lines[0]["actorId"].asText() shouldBe partner.sub
        val event = outboxWhere(BillingEvents.FIRM_INVOICE_PAID, "invoiceId", issued.id).single()
        event["actorId"].asText() shouldBe partner.sub
        // whole values and field names only: "120" turns up inside a random id now and then
        event.map { it.asText() }.none { it.matches(Regex("120([.,]00?)?")) } shouldBe true
        listOf("amount", "paid", "total").none(event::has) shouldBe true
        get("payments?invoice=${issued.id}", partner).body!!["items"].size() shouldBe 2
    }

    private fun partlyPaid(invoiceId: String) = outboxWhere(InvoiceEventSubjects.PARTLY_PAID, "invoiceId", invoiceId)

    @Test
    fun `each part payment publishes the partly paid event once, the payment that completes it only paid`() {
        val partner = partner(newFirm())
        val issued = issue(newInvoice(partner), partner)
        partlyPaid(issued.id) shouldBe emptyList()
        val first = pay(issued, partner, "20.00")
        val event = partlyPaid(issued.id).single()
        event["eventId"].isTextual shouldBe true
        event["firmId"].asText() shouldBe partner.firm
        event["clientId"].isTextual shouldBe true
        event["actorId"].asText() shouldBe partner.sub
        // ids and codes only: no amount, currency or total
        listOf("amount", "paid", "total", "currency").none(event::has) shouldBe true
        val second = pay(first, partner, "30.00")
        partlyPaid(issued.id).size shouldBe 2
        partlyPaid(issued.id).map { it["eventId"].asText() }.distinct().size shouldBe 2
        outboxWhere(BillingEvents.FIRM_INVOICE_PAID, "invoiceId", issued.id) shouldBe emptyList()
        pay(second, partner, "70.00").body!!["status"]["key"].asText() shouldBe "paid"
        partlyPaid(issued.id).size shouldBe 2
        outboxWhere(BillingEvents.FIRM_INVOICE_PAID, "invoiceId", issued.id).size shouldBe 1
    }

    @Test
    fun `a part payment of an overdue invoice publishes the partly paid event too`() {
        val firm = newFirm()
        val partner = partner(firm)
        val issued = issue(newInvoice(partner), partner)
        inFirm(firm) { jdbc.sql("update invoice set status = 'overdue' where id = cast(? as uuid)").param(issued.id).update() }
        pay(invoiceOf(partner, issued.id), partner, "50.00").body!!["status"]["key"].asText() shouldBe "overdue"
        outboxWhere(InvoiceEventSubjects.PARTLY_PAID, "invoiceId", issued.id).size shouldBe 1
    }

    @Test
    fun `a payment of an overdue invoice keeps it overdue until it is paid`() {
        val firm = newFirm()
        val partner = partner(firm)
        val issued = issue(newInvoice(partner), partner)
        inFirm(firm) { jdbc.sql("update invoice set status = 'overdue' where id = cast(? as uuid)").param(issued.id).update() }
        val current = invoiceOf(partner, issued.id)
        val part = pay(current, partner, "50.00")
        part.body!!["status"]["key"].asText() shouldBe "overdue"
        historyMoves("invoices/${issued.id}", partner).first() shouldBe "-"
        pay(part, partner, "70.00").body!!["status"]["key"].asText() shouldBe "paid"
    }

    @Test
    fun `a retry with the same key records nothing new, another body with it is refused`() {
        val partner = partner(newFirm())
        val issued = issue(newInvoice(partner), partner)
        val key = someone()
        val first = pay(issued, partner, "30.00", key)
        val again = pay(issued, partner, "30.00", key)
        again.status shouldBe 201
        again.version shouldBe first.version
        again.body!!["data"]["paid"]["amount"].asText() shouldBe "30.00"
        pay(issued, partner, "31.00", key).code shouldBe "idempotency_key_reused"
        get("payments?invoice=${issued.id}", partner).body!!["items"].size() shouldBe 1
    }

    @Test
    fun `a payment is checked against the invoice, its version, currency, date and what is open`() {
        val partner = partner(newFirm())
        val draft = newInvoice(partner)
        pay(draft, partner, "10.00").code shouldBe "transition_not_allowed"
        val issued = issue(draft, partner)
        pay(issued, partner, "10.00", ifMatch = "\"1\"").code shouldBe "record_changed"
        pay(issued, partner, "10.00", ifMatch = null).status shouldBe 428
        val bgn = payIn(issued, partner, "10.00", "BGN")
        bgn.code shouldBe "validation_failed"
        bgn.body!!["errors"][0]["code"].asText() shouldBe "wrong_currency"
        pay(issued, partner, "0.00").body!!["errors"][0]["code"].asText() shouldBe "not_positive"
        pay(issued, partner, "120.01").code shouldBe "overpayment"
        pay(issued, partner, "120.00").body!!["status"]["key"].asText() shouldBe "paid"
        pay(invoiceOf(partner, issued.id), partner, "1.00").code shouldBe "transition_not_allowed"
        val credited = issue(newInvoice(partner), partner)
        val note = move("invoices/${credited.id}", partner, credited.ifMatch(), "credited", mapOf("reason" to "Example"))
        pay(note, partner, "1.00").code shouldBe "transition_not_allowed"
        val creditNote = invoiceOf(partner, note.body!!["data"]["creditedBy"].asText())
        pay(creditNote, partner, "1.00").code shouldBe "transition_not_allowed"
    }

    @Test
    fun `a member may not move an invoice to paid by hand`() {
        val partner = partner(newFirm())
        val issued = issue(newInvoice(partner), partner)
        move("invoices/${issued.id}", partner, issued.ifMatch(), "paid").code shouldBe "permission_missing"
        move("invoices/${issued.id}", partner, issued.ifMatch(), "overdue").code shouldBe "permission_missing"
    }

    @Test
    fun `payments are recorded by partners, read by members who may see the client, hidden elsewhere`() {
        val firm = newFirm()
        val partner = partner(firm)
        val accountant = accountant(firm)
        val reception = member(firm, "reception")
        val issued = issue(newInvoice(partner), partner)
        pay(issued, accountant, "10.00").code shouldBe "partner_only"
        pay(issued, reception, "10.00").status shouldBe 403
        pay(issued, partner(newFirm()), "10.00").status shouldBe 404
        pay(issued, partner, "10.00").status shouldBe 201
        get("payments?invoice=${issued.id}", accountant).body!!["items"].size() shouldBe 1
        get("payments", reception).status shouldBe 403
        get("payments?invoice=${issued.id}", partner(newFirm())).body!!["items"].size() shouldBe 0
        val hidden = someone()
        val restricted = issue(newInvoice(partner, hidden), partner)
        pay(restricted, partner, "5.00").status shouldBe 201
        restrict(firm, hidden, partner.sub)
        get("payments?client=$hidden", accountant).body!!["items"].size() shouldBe 0
        get("payments?client=$hidden", partner).body!!["items"].size() shouldBe 1
        pay(invoiceOf(partner, restricted.id), accountant, "1.00").status shouldBe 404
        val payment = get("payments?client=$hidden", partner).body!!["items"][0]
        payment["source"].asText() shouldBe "manual"
        payment["recordedBy"].asText() shouldBe partner.sub
        payment["amount"]["amount"].asText() shouldBe "5.00"
        get("payments?limit=0", partner).code shouldBe "validation_failed"
        get("payments?cursor=x", partner).code shouldBe "validation_failed"
    }

    @Test
    fun `the payments list pages newest first`() {
        val partner = partner(newFirm())
        val issued = issue(newInvoice(partner), partner)
        val first = pay(issued, partner, "1.00")
        pay(first, partner, "2.00")
        val page = get("payments?invoice=${issued.id}&limit=1", partner).body!!
        page["items"][0]["amount"]["amount"].asText() shouldBe "2.00"
        val next = get("payments?invoice=${issued.id}&limit=1&cursor=${page["nextCursor"].asText()}", partner).body!!
        next["items"][0]["amount"]["amount"].asText() shouldBe "1.00"
        next["nextCursor"].isNull shouldBe true
    }

    @Test
    fun `a reminder asks for a notice to the client's portal contacts, ids only, and leaves a history line`() {
        val firm = newFirm()
        val partner = partner(firm)
        val client = someone()
        val contact = contact(firm, client)
        val draft = newInvoice(partner, client)
        post("invoices/${draft.id}/remind", partner, emptyMap<String, Any>()).code shouldBe "transition_not_allowed"
        val issued = issue(draft, partner)
        post("invoices/${issued.id}/remind", accountant(firm), emptyMap<String, Any>()).code shouldBe "partner_only"
        post("invoices/${issued.id}/remind", partner, emptyMap<String, Any>()).status shouldBe 202
        val notice =
            outboxWhere(NotifyContract.REQUESTED, "eventKey", "billing.invoice.reminder").single {
                it["refs"]["invoiceId"].asText() ==
                    issued.id
            }
        notice["recipientIds"].map { it.asText() } shouldContainExactly listOf(contact.sub)
        notice["recipientAudience"].asText() shouldBe "contact"
        notice["refs"]["clientId"].asText() shouldBe client
        notice["actorId"].asText() shouldBe partner.sub
        val line = get("invoices/${issued.id}/history", partner).body!!["items"][0]
        line["kind"].asText() shouldBe "system"
        line["note"].asText() shouldBe "reminder"
        post("invoices/${issue(newInvoice(partner), partner).id}/remind", partner, emptyMap<String, Any>()).status shouldBe 202
    }
}
