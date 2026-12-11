package bg.taxfiller.billing

import bg.taxfiller.messaging.SearchEvents
import io.kotest.matchers.collections.shouldContainExactly
import io.kotest.matchers.shouldBe
import io.kotest.matchers.string.shouldNotContain
import org.junit.jupiter.api.Test

/** The search feed (AX12): an invoice is announced by the number it is issued with, never by a draft, a line or an amount. */
class SearchFeedTest : BillingTestBase() {
    @Test
    fun `a draft is not announced, an issued invoice and its credit note are, with their number and state only`() {
        val partner = partner(newFirm())
        val draft = newInvoice(partner)
        outboxWhere(SearchEvents.DOC_UPSERTED, "docId", draft.id).size shouldBe 0
        delete("invoices/${draft.id}", partner, draft.ifMatch()).status shouldBe 204
        outboxWhere(SearchEvents.DOC_REMOVED, "docId", draft.id).size shouldBe 0

        val issued = issue(newInvoice(partner), partner)
        val upserted = outboxWhere(SearchEvents.DOC_UPSERTED, "docId", issued.id).single()
        upserted["docType"].asText() shouldBe "invoice"
        upserted["label"].asText() shouldBe "0000000001"
        upserted["state"].asText() shouldBe "issued"
        upserted["clientId"].asText() shouldBe issued.body!!["data"]["clientId"].asText()

        val credited = move("invoices/${issued.id}", partner, issued.ifMatch(), "credited", mapOf("reason" to "Wrong period"))
        credited.status shouldBe 200
        outboxWhere(SearchEvents.DOC_UPSERTED, "docId", issued.id).map { it["state"].asText() } shouldContainExactly
            listOf("issued", "credited")
        val note = outboxWhere(SearchEvents.DOC_UPSERTED, "docId", credited.body!!["data"]["creditedBy"].asText()).single()
        note["label"].asText() shouldBe "0000000002"
        val all = outboxWhere(SearchEvents.DOC_UPSERTED, "clientId", upserted["clientId"].asText()).joinToString { it.toString() }
        all.shouldNotContain("Wrong period")
        all.shouldNotContain("120.00")
    }
}
