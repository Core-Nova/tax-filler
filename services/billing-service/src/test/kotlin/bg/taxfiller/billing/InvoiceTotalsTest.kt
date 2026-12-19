package bg.taxfiller.billing

import io.kotest.matchers.collections.shouldContainExactlyInAnyOrder
import io.kotest.matchers.shouldBe
import org.junit.jupiter.api.Test

/** `GET /v1/invoice-totals`: the totals insights-service's reports read, with billing's own access rules. */
class InvoiceTotalsTest : BillingTestBase() {
    private fun totals(
        who: Member,
        vararg ids: String,
    ): Answer = get("invoice-totals?ids=${ids.joinToString(",")}", who)

    private fun ids(answer: Answer) = answer.body!!["items"].map { it["invoiceId"].asText() }

    @Test
    fun `issued invoices give their total and currency, drafts and unknown ids are left out`() {
        val partner = partner(newFirm())
        val issued = issue(newInvoice(partner), partner)
        val draft = newInvoice(partner)
        val answer = totals(partner, issued.id, draft.id, someone())
        answer.status shouldBe 200
        val item = answer.body!!["items"].single()
        item["invoiceId"].asText() shouldBe issued.id
        item["total"]["amount"].asText() shouldBe "120.00"
        item["total"]["currency"].asText() shouldBe "EUR"
        totals(partner).body!!["items"].size() shouldBe 0
    }

    private fun paidOf(
        who: Member,
        id: String,
    ): Pair<String, String> {
        val item = totals(who, id).body!!["items"].single()
        return item["paid"]["amount"].asText() to item["paid"]["currency"].asText()
    }

    @Test
    fun `the paid so far is zero when unpaid, grows with each part payment and equals the total when paid`() {
        val partner = partner(newFirm())
        var current = issue(newInvoice(partner), partner)
        paidOf(partner, current.id) shouldBe ("0.00" to "EUR")
        current = pay(current, partner, "33.33")
        paidOf(partner, current.id) shouldBe ("33.33" to "EUR")
        current = pay(current, partner, "10.10")
        paidOf(partner, current.id) shouldBe ("43.43" to "EUR")
        current = pay(current, partner, "76.57")
        current.body!!["status"]["key"].asText() shouldBe "paid"
        paidOf(partner, current.id) shouldBe ("120.00" to "EUR")
        totals(partner, current.id).body!!["items"].single()["total"]["amount"].asText() shouldBe "120.00"
    }

    @Test
    fun `another firm's invoices and restricted clients' invoices are left out, as in the lists`() {
        val firm = newFirm()
        val partner = partner(firm)
        val accountant = accountant(firm)
        val open = issue(newInvoice(partner), partner)
        val hiddenClient = someone()
        val hidden = issue(newInvoice(partner, hiddenClient), partner)
        ids(totals(accountant, open.id, hidden.id)) shouldContainExactlyInAnyOrder listOf(open.id, hidden.id)
        restrict(firm, hiddenClient, partner.sub)
        ids(totals(accountant, open.id, hidden.id)) shouldContainExactlyInAnyOrder listOf(open.id)
        ids(totals(partner, open.id, hidden.id)) shouldContainExactlyInAnyOrder listOf(open.id, hidden.id)
        totals(partner(newFirm()), open.id).body!!["items"].size() shouldBe 0
    }

    @Test
    fun `it needs invoice read, takes at most 200 ids and refuses a bad id`() {
        val firm = newFirm()
        val partner = partner(firm)
        totals(member(firm, "reception"), someone()).status shouldBe 403
        val tooMany = Array(201) { someone() }
        val refused = totals(partner, *tooMany)
        refused.status shouldBe 400
        get("invoice-totals?ids=not-a-uuid", partner).status shouldBe 400
        totals(partner, *Array(200) { someone() }).status shouldBe 200
    }
}
