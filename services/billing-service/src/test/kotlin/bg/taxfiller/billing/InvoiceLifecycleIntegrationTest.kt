package bg.taxfiller.billing

import bg.taxfiller.messaging.BillingEvents
import io.kotest.matchers.collections.shouldContainExactlyInAnyOrder
import io.kotest.matchers.shouldBe
import org.junit.jupiter.api.Test
import java.util.concurrent.CountDownLatch
import java.util.concurrent.Executors

/**
 * Invoices and payments against the real PostgreSQL through the HTTP API (the test application is the base class's
 * `@SpringBootTest`): races on one version, numbering per firm, exact decimal sums, and writes by another firm.
 */
class InvoiceLifecycleIntegrationTest : BillingTestBase() {
    /** Runs [calls] at the same moment on separate threads and answers what each returned. */
    private fun <T> together(calls: List<() -> T>): List<T> {
        val pool = Executors.newFixedThreadPool(calls.size)
        val start = CountDownLatch(1)
        try {
            val futures = calls.map { call -> pool.submit<T> { start.await().let { call() } } }
            start.countDown()
            return futures.map { it.get() }
        } finally {
            pool.shutdown()
        }
    }

    private fun number(
        who: Member,
        id: String,
    ): String = get("invoices/$id", who).body!!["data"]["number"].asText()

    @Test
    fun `part payments in cents add up exactly and the last cent closes the invoice`() {
        val partner = partner(newFirm())
        var current = issue(newInvoice(partner), partner)
        listOf("33.33", "33.33", "33.33").forEach { cents ->
            current = pay(current, partner, cents).also { it.status shouldBe 201 }
        }
        current.body!!["status"]["key"].asText() shouldBe "partial"
        current.body!!["data"]["paid"]["amount"].asText() shouldBe "99.99"
        current = pay(current, partner, "20.01")
        current.body!!["status"]["key"].asText() shouldBe "paid"
        current.body!!["data"]["paid"]["amount"].asText() shouldBe "120.00"
        pay(current, partner, "0.01").code shouldBe "transition_not_allowed"
    }

    @Test
    fun `line amounts keep two decimals and VAT is rounded to the cent`() {
        val partner = partner(newFirm())
        val lines = listOf(mapOf("description" to "Example service", "quantity" to "3", "unitPrice" to "12.35"))
        val data = newInvoice(partner, lines = lines).body!!["data"]
        data["lines"][0]["net"].asText() shouldBe "37.05"
        data["total"]["amount"].asText() shouldBe "44.46"
        data["total"]["currency"].asText() shouldBe "EUR"
    }

    @Test
    fun `payments sent at once on one version record one payment`() {
        val partner = partner(newFirm())
        val issued = issue(newInvoice(partner), partner)
        val answers = together((1..5).map { { pay(issued, partner, "10.00") } })
        answers.count { it.status == 201 } shouldBe 1
        answers.filter { it.status != 201 }.forEach { (it.status in setOf(409, 412)) shouldBe true }
        get("payments?invoice=${issued.id}", partner).body!!["items"].size() shouldBe 1
        get("invoices/${issued.id}", partner).body!!["data"]["paid"]["amount"].asText() shouldBe "10.00"
    }

    @Test
    fun `the same payment retried at once with one key records one payment`() {
        val partner = partner(newFirm())
        val issued = issue(newInvoice(partner), partner)
        val key = someone()
        val answers = together((1..4).map { { pay(issued, partner, "25.00", key) } })
        answers.none { it.status >= 500 } shouldBe true
        answers.any { it.status == 201 } shouldBe true
        get("payments?invoice=${issued.id}", partner).body!!["items"].size() shouldBe 1
        get("invoices/${issued.id}", partner).body!!["data"]["paid"]["amount"].asText() shouldBe "25.00"
    }

    @Test
    fun `an invoice credited at once is credited once, with one numbered note`() {
        val partner = partner(newFirm())
        val issued = issue(newInvoice(partner), partner)
        val answers =
            together((1..4).map { { move("invoices/${issued.id}", partner, issued.ifMatch(), "credited", mapOf("reason" to "Example")) } })
        answers.count { it.status == 200 } shouldBe 1
        get("invoices?kind=credit_note", partner).body!!["items"].size() shouldBe 1
        outboxWhere(BillingEvents.FIRM_INVOICE_CREDITED, "invoiceId", issued.id).size shouldBe 1
        val credited = get("invoices/${issued.id}", partner)
        credited.body!!["status"]["key"].asText() shouldBe "credited"
        move("invoices/${issued.id}", partner, credited.ifMatch(), "credited", mapOf("reason" to "Again")).code shouldBe
            "transition_not_allowed"
    }

    @Test
    fun `each firm numbers from one with no gaps, invoices and credit notes in one run`() {
        val firms = (1..2).map { partner(newFirm()) }
        val drafts = firms.associateWith { who -> (1..4).map { newInvoice(who) } }
        val calls = drafts.flatMap { (who, list) -> list.map { draft -> { issue(draft, who) } } }
        together(calls)
        firms.forEach { who ->
            val numbers = drafts.getValue(who).map { number(who, it.id) }
            numbers shouldContainExactlyInAnyOrder (1..4).map { it.toString().padStart(10, '0') }
        }
        val first = firms[0]
        val toCredit = get("invoices?limit=1", first).body!!["items"][0]["id"].asText()
        val credited = get("invoices/$toCredit", first)
        val note = move("invoices/$toCredit", first, credited.ifMatch(), "credited", mapOf("reason" to "Example"))
        number(first, note.body!!["data"]["creditedBy"].asText()) shouldBe "0000000005"
    }

    @Test
    fun `a partly paid invoice can be credited and then takes no more payments`() {
        val partner = partner(newFirm())
        val partial = pay(issue(newInvoice(partner), partner), partner, "40.00")
        val credited = move("invoices/${partial.id}", partner, partial.ifMatch(), "credited", mapOf("reason" to "Example"))
        credited.status shouldBe 200
        pay(get("invoices/${partial.id}", partner), partner, "1.00").code shouldBe "transition_not_allowed"
    }

    @Test
    fun `another firm's partner changes nothing of an invoice, which keeps its version`() {
        val partner = partner(newFirm())
        val draft = newInvoice(partner)
        val issued = issue(newInvoice(partner), partner)
        val foreign = partner(newFirm())
        patch("invoices/${draft.id}", foreign, draft.ifMatch(), mapOf("note" to "x")).status shouldBe 404
        delete("invoices/${draft.id}", foreign, draft.ifMatch()).status shouldBe 404
        move("invoices/${draft.id}", foreign, draft.ifMatch(), "issued").status shouldBe 404
        pay(issued, foreign, "10.00").status shouldBe 404
        move("invoices/${issued.id}", foreign, issued.ifMatch(), "credited", mapOf("reason" to "Example")).status shouldBe 404
        post("invoices/${issued.id}/remind", foreign, emptyMap<String, Any>()).status shouldBe 404
        get("payments?invoice=${issued.id}", foreign).body!!["items"].size() shouldBe 0
        get("invoices/${draft.id}", partner).version shouldBe draft.version
        get("invoices/${issued.id}", partner).version shouldBe issued.version
    }

    @Test
    fun `accountants and reception cannot pay, credit or remind`() {
        val firm = newFirm()
        val partner = partner(firm)
        val issued = issue(newInvoice(partner), partner)
        val reception = member(firm, "reception")
        val accountant = accountant(firm)
        pay(issued, accountant, "10.00").status shouldBe 403
        pay(issued, reception, "10.00").status shouldBe 403
        move("invoices/${issued.id}", reception, issued.ifMatch(), "credited", mapOf("reason" to "x")).status shouldBe 403
        post("invoices/${issued.id}/remind", reception, emptyMap<String, Any>()).status shouldBe 403
        get("invoices/${issued.id}", partner).version shouldBe issued.version
    }
}
