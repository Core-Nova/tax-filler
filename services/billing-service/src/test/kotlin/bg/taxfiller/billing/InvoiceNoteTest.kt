package bg.taxfiller.billing

import bg.taxfiller.billing.service.OverdueSweepService
import bg.taxfiller.messaging.BillingEvents
import com.fasterxml.jackson.databind.JsonNode
import io.kotest.matchers.collections.shouldContainExactly
import io.kotest.matchers.collections.shouldContainExactlyInAnyOrder
import io.kotest.matchers.shouldBe
import org.junit.jupiter.api.Test
import org.springframework.beans.factory.annotation.Autowired
import org.springframework.http.MediaType
import org.springframework.test.web.servlet.post
import java.util.concurrent.CountDownLatch
import java.util.concurrent.Executors

/**
 * V50: credit notes to paid and open invoices, in full and in part, and debit notes: figures, references, balances, refunds,
 * reminders, the overdue sweep, races and who may not. Made-up texts and random ids only.
 */
class InvoiceNoteTest : BillingTestBase() {
    @Autowired lateinit var sweep: OverdueSweepService

    private fun note(
        kind: String,
        invoice: Answer,
        who: Member,
        body: Map<String, Any?>,
        key: String = someone(),
    ): Answer =
        read(
            mvc
                .post("/v1/invoices/${invoice.id}/$kind-notes") {
                    header("Authorization", "Bearer ${who.token}")
                    header("Idempotency-Key", key)
                    header("If-Match", invoice.ifMatch())
                    contentType = MediaType.APPLICATION_JSON
                    content = json.writeValueAsString(body)
                }.andReturn()
                .response,
        )

    private fun discount(
        amount: String,
        currency: String = "EUR",
    ) = mapOf("reason" to "Example discount", "amount" to mapOf("amount" to amount, "currency" to currency))

    private fun increase(vararg more: Pair<String, Any>) =
        mapOf("reason" to "Example increase", "lines" to listOf(mapOf("description" to "More work", "unitPrice" to "50.00")), *more)

    private fun again(
        invoice: Answer,
        who: Member,
    ): Answer = get("invoices/${invoice.id}", who)

    private fun state(answer: Answer): String = answer.body!!["status"]["key"].asText()

    private fun data(answer: Answer): JsonNode = answer.body!!["data"]

    private fun totals(
        who: Member,
        id: String,
    ): List<String> {
        val item = get("invoice-totals?ids=$id", who).body!!["items"].single()
        return listOf("total", "paid", "credited").map { item[it]["amount"].asText() }
    }

    @Test
    fun `a paid invoice gets a credit note for a discount and stays paid`() {
        val partner = partner(newFirm())
        val paid = pay(issue(newInvoice(partner), partner), partner, "120.00")
        val made = note("credit", paid, partner, discount("60.00"))
        made.status shouldBe 201
        val note = data(made)
        note["kind"].asText() shouldBe "credit_note"
        note["creditOf"].asText() shouldBe paid.id
        note["number"].asText() shouldBe "0000000002"
        note["net"]["amount"].asText() shouldBe "-50.00"
        note["vat"]["amount"].asText() shouldBe "-10.00"
        note["total"]["amount"].asText() shouldBe "-60.00"
        note["noteReason"].asText() shouldBe "Example discount"
        note["invoiceRef"]["number"].asText() shouldBe "0000000001"
        note["invoiceRef"]["issueDate"].asText() shouldBe data(paid)["issueDate"].asText()
        note["recipient"]["name"].asText() shouldBe "Sample Client Ltd"
        note["issuer"]["name"].asText() shouldBe "Example Accounting Ltd"
        note["lines"][0]["creditedLineId"].asText() shouldBe data(paid)["lines"][0]["id"].asText()
        note.has("dueDate") shouldBe false
        val after = again(paid, partner)
        state(after) shouldBe "paid"
        data(after)["credited"]["amount"].asText() shouldBe "60.00"
        data(after)["creditNoteIds"].map { it.asText() } shouldContainExactly listOf(made.id)
        data(after).has("creditedBy") shouldBe false
        totals(partner, paid.id) shouldContainExactly listOf("60.00", "120.00", "60.00")
        outboxWhere(BillingEvents.FIRM_INVOICE_CREDITED, "invoiceId", paid.id).size shouldBe 0
        get("invoices/${paid.id}/history", partner).body!!["items"][0]["note"].asText() shouldBe "Example discount"
    }

    @Test
    fun `several notes never take more than the rest, and the last one makes the invoice credited`() {
        val partner = partner(newFirm())
        val issued = issue(newInvoice(partner), partner)
        note("credit", issued, partner, discount("20.00")).status shouldBe 201
        note("credit", issued, partner, discount("20.00")).code shouldBe "record_changed"
        note("credit", again(issued, partner), partner, discount("40.00")).status shouldBe 201
        val tooMuch = note("credit", again(issued, partner), partner, discount("60.01"))
        tooMuch.status shouldBe 422
        tooMuch.code shouldBe "credit_too_high"
        tooMuch.body!!["creditable"].asText() shouldBe "60.00"
        val last = note("credit", again(issued, partner), partner, mapOf("reason" to "Example rest"))
        data(last)["total"]["amount"].asText() shouldBe "-60.00"
        data(last)["creditReason"].asText() shouldBe "Example rest"
        val credited = again(issued, partner)
        state(credited) shouldBe "credited"
        data(credited)["creditedBy"].asText() shouldBe last.id
        data(credited)["creditNoteIds"].size() shouldBe 3
        totals(partner, issued.id) shouldContainExactly listOf("0.00", "0.00", "120.00")
        outboxWhere(BillingEvents.FIRM_INVOICE_CREDITED, "invoiceId", issued.id).single()["creditNoteId"].asText() shouldBe last.id
        note("credit", credited, partner, discount("1.00")).code shouldBe "transition_not_allowed"
        note("credit", last, partner, discount("1.00")).code shouldBe "transition_not_allowed"
        note("debit", credited, partner, increase()).code shouldBe "transition_not_allowed"
    }

    @Test
    fun `the credit move after a note in part takes only the rest`() {
        val partner = partner(newFirm())
        val issued = issue(newInvoice(partner), partner)
        note("credit", issued, partner, discount("50.00")).status shouldBe 201
        val moved = move("invoices/${issued.id}", partner, again(issued, partner).ifMatch(), "credited", mapOf("reason" to "Example"))
        moved.status shouldBe 200
        val rest = get("invoices/${data(moved)["creditedBy"].asText()}", partner)
        data(rest)["total"]["amount"].asText() shouldBe "-70.00"
    }

    @Test
    fun `notes sent at once credit the rest once, with no gap in the numbers`() {
        val partner = partner(newFirm())
        val issued = issue(newInvoice(partner), partner)
        val pool = Executors.newFixedThreadPool(5)
        val start = CountDownLatch(1)
        val answers =
            try {
                val calls = (1..5).map { pool.submit<Answer> { start.await().let { note("credit", issued, partner, discount("70.00")) } } }
                start.countDown()
                calls.map { it.get() }
            } finally {
                pool.shutdown()
            }
        answers.count { it.status == 201 } shouldBe 1
        answers.filter { it.status != 201 }.map { it.code }.distinct() shouldContainExactly listOf("record_changed")
        data(again(issued, partner))["credited"]["amount"].asText() shouldBe "70.00"
        data(issue(newInvoice(partner), partner))["number"].asText() shouldBe "0000000003"
    }

    @Test
    fun `a retry with the same key answers the first note, on another invoice it is refused`() {
        val partner = partner(newFirm())
        val issued = issue(newInvoice(partner), partner)
        val other = issue(newInvoice(partner), partner)
        val key = someone()
        val first = note("credit", issued, partner, discount("10.00"), key)
        note("credit", issued, partner, discount("10.00"), key).id shouldBe first.id
        note("credit", other, partner, discount("10.00"), key).code shouldBe "idempotency_key_reused"
        data(again(issued, partner))["credited"]["amount"].asText() shouldBe "10.00"
    }

    @Test
    fun `lines are credited in part or whole, and a finished line's extra work is billable again`() {
        val partner = partner(newFirm())
        val client = someone()
        val work = newExtraWork(partner, client, "80.00")
        val lines = listOf(mapOf("description" to "Bookkeeping", "unitPrice" to "100.00"), mapOf("extraWorkId" to work.id))
        val issued = issue(newInvoice(partner, client, lines), partner)
        val ids = data(issued)["lines"].map { it["id"].asText() }
        val body = mapOf("reason" to "Example", "lines" to listOf(mapOf("lineId" to ids[0], "net" to "25.00"), mapOf("lineId" to ids[1])))
        val made = note("credit", issued, partner, body)
        made.status shouldBe 201
        data(made)["lines"].map { it["net"].asText() } shouldContainExactly listOf("-25.00", "-80.00")
        data(made)["total"]["amount"].asText() shouldBe "-126.00"
        state(get("extra-work/${work.id}", partner)) shouldBe "open"
        state(again(issued, partner)) shouldBe "issued"
        val both = discount("1.00") + ("lines" to listOf(mapOf("lineId" to ids[0])))
        note("credit", again(issued, partner), partner, both).body!!["errors"][0]["code"].asText() shouldBe "one_of"
        val unknown = mapOf("reason" to "Example", "lines" to listOf(mapOf("lineId" to someone())))
        note("credit", again(issued, partner), partner, unknown).body!!["errors"][0]["code"].asText() shouldBe "not_found"
    }

    @Test
    fun `a credit note that covers what is open settles the invoice, and payments count against the rest`() {
        val partner = partner(newFirm())
        val partial = pay(issue(newInvoice(partner), partner), partner, "100.00")
        note("credit", partial, partner, discount("5.00")).status shouldBe 201
        val open = again(partial, partner)
        state(open) shouldBe "partial"
        pay(open, partner, "15.01").code shouldBe "overpayment"
        note("credit", open, partner, discount("15.00")).status shouldBe 201
        val settled = again(partial, partner)
        state(settled) shouldBe "paid"
        data(settled)["paidOn"].asText() shouldBe sofiaToday().toString()
        outboxWhere(BillingEvents.FIRM_INVOICE_PAID, "invoiceId", partial.id).size shouldBe 1
        val second = issue(newInvoice(partner), partner)
        note("credit", second, partner, discount("20.00")).status shouldBe 201
        state(pay(again(second, partner), partner, "100.00")) shouldBe "paid"
    }

    @Test
    fun `a credited part of an online payment may go back, and no more`() {
        val firm = newFirm()
        val partner = partner(firm)
        val client = someone()
        val payer = contact(firm, client, listOf("pay"))
        val issued = issue(newInvoice(partner, client), partner)
        val link = post("portal/invoices/${issued.id}/checkout", payer, emptyMap<String, Any>())
        webhook(succeeded(link.body!!["checkoutUrl"].asText().substringAfterLast('/'), "120.00")).status shouldBe 204
        note("credit", again(issued, partner), partner, discount("30.00")).status shouldBe 201
        val payment = get("payments?invoice=${issued.id}", partner).body!!["items"].single()["id"].asText()
        val ask = { amount: String -> mapOf("paymentId" to payment, "amount" to mapOf("amount" to amount, "currency" to "EUR")) }
        create("invoices/${issued.id}/refunds", partner, ask("30.01")).body!!["refundable"].asText() shouldBe "30.00"
        create("invoices/${issued.id}/refunds", partner, ask("30.00")).body!!["status"].asText() shouldBe "succeeded"
        state(again(issued, partner)) shouldBe "paid"
    }

    @Test
    fun `the portal's checkout asks for the rest, and a contact does not see the firm's bookkeeping`() {
        val firm = newFirm()
        val partner = partner(firm)
        val client = someone()
        val payer = contact(firm, client, listOf("pay"))
        val late = issueWith(newInvoice(partner, client), partner, issueInput(sofiaToday().minusDays(20)))
        note("credit", late, partner, discount("30.00")).status shouldBe 201
        val link = post("portal/invoices/${late.id}/checkout", payer, emptyMap<String, Any>())
        link.body!!["amount"]["amount"].asText() shouldBe "90.00"
        val seen = data(get("portal/invoices/${late.id}", payer))
        seen["credited"]["amount"].asText() shouldBe "30.00"
        listOf("warnings", "creditedLines").filter { seen.has(it) } shouldBe emptyList()
    }

    @Test
    fun `an overdue invoice is settled by a note, and an open rest still becomes overdue`() {
        val partner = partner(newFirm())
        val rest = lateInvoice(partner)
        val covered = lateInvoice(partner)
        note("credit", rest, partner, discount("20.00")).status shouldBe 201
        pay(covered, partner, "100.00").status shouldBe 201
        drain()
        state(again(rest, partner)) shouldBe "overdue"
        post("invoices/${rest.id}/remind", partner, emptyMap<String, Any>()).status shouldBe 202
        note("credit", again(covered, partner), partner, discount("20.00")).status shouldBe 201
        state(again(covered, partner)) shouldBe "paid"
        post("invoices/${covered.id}/remind", partner, emptyMap<String, Any>()).code shouldBe "transition_not_allowed"
    }

    private fun lateInvoice(who: Member): Answer {
        val body =
            mapOf(
                "clientId" to someone(),
                "period" to "2026-11",
                "dueDate" to sofiaToday().minusDays(3).toString(),
                "lines" to listOf(mapOf("description" to "Example", "unitPrice" to "100.00")),
            )
        return issue(create("invoices", who, body), who)
    }

    private fun drain() {
        while (sweep.runOnce(500) == 500) {
            // other tests' invoices may be due too
        }
    }

    @Test
    fun `a debit note to a paid invoice is paid, overdue and credited on its own`() {
        val firm = newFirm()
        val partner = partner(firm)
        val paid = pay(issue(newInvoice(partner), partner), partner, "120.00")
        val made = note("debit", paid, partner, increase("dueDate" to sofiaToday().minusDays(1).toString()))
        made.status shouldBe 201
        val debit = data(made)
        debit["kind"].asText() shouldBe "debit_note"
        debit["debitOf"].asText() shouldBe paid.id
        debit["invoiceRef"]["number"].asText() shouldBe "0000000001"
        debit["total"]["amount"].asText() shouldBe "60.00"
        debit["number"].asText() shouldBe "0000000002"
        state(again(paid, partner)) shouldBe "paid"
        data(again(paid, partner))["debitNoteIds"].map { it.asText() } shouldContainExactly listOf(made.id)
        outboxWhere(BillingEvents.FIRM_INVOICE_ISSUED, "invoiceId", made.id).single().has("dueDate") shouldBe true
        drain()
        state(again(made, partner)) shouldBe "overdue"
        val part = note("credit", again(made, partner), partner, discount("10.00"))
        data(part)["creditOf"].asText() shouldBe made.id
        data(part)["invoiceRef"]["invoiceId"].asText() shouldBe paid.id
        state(pay(again(made, partner), partner, "50.00")) shouldBe "paid"
        note("debit", again(made, partner), partner, increase()).code shouldBe "transition_not_allowed"
        get("invoices?kind=debit_note", partner).body!!["items"].map { it["id"].asText() } shouldContainExactlyInAnyOrder listOf(made.id)
    }

    @Test
    fun `a debit note is an increase written by hand, with a ground for no VAT`() {
        val partner = partner(newFirm())
        val issued = issue(newInvoice(partner), partner)
        val fee = mapOf("lines" to listOf(mapOf("engagementId" to someone(), "description" to "x", "unitPrice" to "1.00")))
        note("debit", issued, partner, increase() + fee).body!!["errors"][0]["code"].asText() shouldBe "not_allowed"
        val lower = mapOf("lines" to listOf(mapOf("description" to "x", "unitPrice" to "-1.00")))
        note("debit", issued, partner, increase() + lower).body!!["errors"][0]["code"].asText() shouldBe "not_positive"
        val silent = mapOf("lines" to listOf(mapOf("description" to "x", "unitPrice" to "1.00", "vatRate" to "0")))
        note("debit", issued, partner, increase() + silent).code shouldBe "no_vat_reason_required"
        note("debit", issued, partner, mapOf("reason" to "Example")).code shouldBe "validation_failed"
        note("debit", issued, partner, increase() - "reason").code shouldBe "validation_failed"
        again(issued, partner).version shouldBe issued.version
    }

    @Test
    fun `notes to an invoice in leva are in euro and keep the leva, the invoice counts in leva`() {
        val firm = newFirm()
        val partner = partner(firm)
        val lines = listOf(mapOf("description" to "Example", "unitPrice" to "200.00"))
        val issued = issue(newInvoice(partner, lines = lines), partner)
        fromLevaTimes(firm, issued.id)
        val old = again(issued, partner)
        note("credit", old, partner, discount("60.00", "BGN")).code shouldBe "recipient_details_missing"
        note("credit", old, partner, discount("60.00")).body!!["errors"][0]["code"].asText() shouldBe "wrong_currency"
        val part = note("credit", old, partner, discount("60.00", "BGN") + ("recipient" to CLIENT))
        part.status shouldBe 201
        data(part)["currency"].asText() shouldBe "EUR"
        data(part)["net"]["amount"].asText() shouldBe "-25.56"
        data(part)["vat"]["amount"].asText() shouldBe "-5.11"
        data(part)["total"]["amount"].asText() shouldBe "-30.67"
        data(part)["original"]["total"].asText() shouldBe "-60.00"
        data(part)["original"]["currency"].asText() shouldBe "BGN"
        data(again(old, partner))["credited"]["amount"].asText() shouldBe "60.00"
        data(again(old, partner))["credited"]["currency"].asText() shouldBe "BGN"
        data(again(old, partner)).has("recipient") shouldBe false
        val more = note("debit", again(old, partner), partner, increase("recipient" to CLIENT))
        data(more)["total"]["amount"].asText() shouldBe "30.67"
        data(more)["original"]["total"].asText() shouldBe "60.00"
        data(more)["paid"]["currency"].asText() shouldBe "EUR"
        val input = mapOf("reason" to "Example", "recipient" to CLIENT)
        val moved = move("invoices/${old.id}", partner, again(old, partner).ifMatch(), "credited", input)
        data(get("invoices/${data(moved)["creditedBy"].asText()}", partner))["original"]["total"].asText() shouldBe "-180.00"
    }

    /** Invoice [id] as one issued before the changeover and before the parties were kept on it. */
    private fun fromLevaTimes(
        firm: String,
        id: String,
    ) {
        inFirm(firm) {
            jdbc
                .sql(
                    "update invoice set data = replace(data::text, '\"EUR\"', '\"BGN\"')::jsonb - 'issuer' - 'recipient' " +
                        "where firm_id = ?::uuid and id = ?::uuid",
                ).params(firm, id)
                .update()
        }
    }

    @Test
    fun `a note's change is dated between the invoice's tax event and today`() {
        val partner = partner(newFirm())
        val today = sofiaToday()
        val issued = issueWith(newInvoice(partner), partner, issueInput(today.minusDays(10)))
        val early = discount("1.00") + ("taxEventDate" to today.minusDays(11).toString())
        note("credit", issued, partner, early).body!!["errors"][0]["code"].asText() shouldBe "too_early"
        val ahead = discount("1.00") + ("taxEventDate" to today.plusDays(1).toString())
        note("credit", issued, partner, ahead).body!!["errors"][0]["code"].asText() shouldBe "in_future"
        val late = note("credit", issued, partner, discount("1.00") + ("taxEventDate" to today.minusDays(6).toString()))
        data(late)["warnings"].map { it.asText() } shouldContainExactly listOf("issued_late")
    }

    @Test
    fun `only a partner of the firm makes notes, and a draft has none`() {
        val firm = newFirm()
        val partner = partner(firm)
        val issued = issue(newInvoice(partner), partner)
        listOf("credit" to discount("1.00"), "debit" to increase()).forEach { (kind, body) ->
            note(kind, issued, accountant(firm), body).status shouldBe 403
            note(kind, issued, member(firm, "reception"), body).status shouldBe 403
            note(kind, issued, partner(newFirm()), body).status shouldBe 404
            note(kind, newInvoice(partner), partner, body).code shouldBe "transition_not_allowed"
        }
        again(issued, partner).version shouldBe issued.version
    }
}
