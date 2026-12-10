package bg.taxfiller.billing

import io.kotest.matchers.collections.shouldContainExactly
import io.kotest.matchers.shouldBe
import org.junit.jupiter.api.Test

/** Extra work: recording it, its currency, write-off and take-back, and how invoices bill and free it. */
class ExtraWorkTest : BillingTestBase() {
    private fun actions(answer: Answer): List<String> = answer.body!!["actions"].map { it["key"].asText() }

    private fun workLine(work: Answer) = listOf(mapOf("extraWorkId" to work.id))

    @Test
    fun `extra work is recorded in the currency of its year, listed and searched`() {
        val firm = newFirm()
        val partner = partner(firm)
        val client = someone()
        val work = newExtraWork(partner, client)
        work.body!!["status"]["key"].asText() shouldBe "open"
        actions(work) shouldContainExactly listOf("writeoff", "edit", "delete")
        val leva =
            mapOf(
                "clientId" to client,
                "description" to "Example",
                "workDate" to "2025-12-01",
                "amount" to mapOf("amount" to "10.00", "currency" to "EUR"),
            )
        create("extra-work", partner, leva).body!!["errors"][0]["code"].asText() shouldBe "wrong_currency"
        create("extra-work", partner, mapOf("clientId" to client)).code shouldBe "validation_failed"
        create("extra-work", accountant(firm), leva).code shouldBe "partner_only"
        get("extra-work?client=$client&q=EXAMPLE", accountant(firm)).body!!["items"].size() shouldBe 1
        get("extra-work?q=nothing-like-it&client=$client", partner).body!!["items"].size() shouldBe 0
        get("extra-work?client=$client", partner).body!!["counts"]["open"].asInt() shouldBe 1
        get("extra-work?sort=amount", partner).code shouldBe "validation_failed"
        val edited = patch("extra-work/${work.id}", partner, work.ifMatch(), mapOf("hours" to "3", "invoiceId" to someone()))
        edited.body!!["data"]["hours"].asText() shouldBe "3"
        edited.body!!["data"].has("invoiceId") shouldBe false
    }

    @Test
    fun `a partner writes extra work off with a reason and takes it back, others may not`() {
        val firm = newFirm()
        val partner = partner(firm)
        val work = newExtraWork(partner)
        move("extra-work/${work.id}", accountant(firm), work.ifMatch(), "written_off").code shouldBe "partner_only"
        val off = move("extra-work/${work.id}", partner, work.ifMatch(), "written_off", mapOf("reason" to "Goodwill"))
        off.body!!["status"]["key"].asText() shouldBe "written_off"
        actions(off) shouldContainExactly listOf("reopen", "edit")
        get("extra-work/${work.id}/history", partner).body!!["items"][0]["note"].asText() shouldBe "Goodwill"
        move("extra-work/${work.id}", partner, off.ifMatch(), "open").body!!["status"]["key"].asText() shouldBe "open"
        move("extra-work/${work.id}", partner, off.ifMatch(), "open").code shouldBe "record_changed"
    }

    @Test
    fun `an invoice carries extra work, one draft at a time, billed on issue, open again on credit`() {
        val partner = partner(newFirm())
        val client = someone()
        val work = newExtraWork(partner, client, "52.00")
        val draft = newInvoice(partner, client, workLine(work))
        val line = draft.body!!["data"]["lines"][0]
        line["description"].asText() shouldBe "Example extra work"
        line["unitPrice"].asText() shouldBe "52.00"
        create("invoices", partner, mapOf("clientId" to client, "period" to "2026-11", "lines" to workLine(work)))
            .body!!["errors"][0]["code"]
            .asText() shouldBe "on_invoice"
        create("invoices", partner, mapOf("clientId" to someone(), "period" to "2026-11", "lines" to workLine(work)))
            .body!!["errors"][0]["code"]
            .asText() shouldBe "not_found"
        val onDraft = get("extra-work/${work.id}", partner)
        actions(onDraft) shouldContainExactly listOf("edit")
        move("extra-work/${work.id}", partner, onDraft.ifMatch(), "written_off").code shouldBe "transition_not_allowed"
        delete("extra-work/${work.id}", partner, onDraft.ifMatch()).body!!["reason"].asText() shouldBe "on_invoice"
        val issued = issue(draft, partner)
        val billed = get("extra-work/${work.id}", partner)
        billed.body!!["status"]["key"].asText() shouldBe "billed"
        billed.body!!["data"]["invoiceId"].asText() shouldBe issued.id
        billed.body!!["lock"]["reason"].asText() shouldBe "invoice_issued"
        patch("extra-work/${work.id}", partner, billed.ifMatch(), mapOf("hours" to "1")).code shouldBe "record_locked"
        delete("extra-work/${work.id}", partner, billed.ifMatch()).body!!["reason"].asText() shouldBe "not_open"
        move("extra-work/${work.id}", partner, billed.ifMatch(), "open").code shouldBe "permission_missing"
        move("invoices/${issued.id}", partner, issued.ifMatch(), "credited", mapOf("reason" to "Billed twice")).status shouldBe 200
        val freed = get("extra-work/${work.id}", partner)
        freed.body!!["status"]["key"].asText() shouldBe "open"
        freed.body!!["data"].has("invoiceId") shouldBe false
        historyMoves("extra-work/${work.id}", partner) shouldContainExactly listOf("open", "billed", "-")
        delete("extra-work/${work.id}", partner, freed.ifMatch()).status shouldBe 204
    }

    @Test
    fun `written-off work is not billed`() {
        val partner = partner(newFirm())
        val client = someone()
        val work = newExtraWork(partner, client)
        move("extra-work/${work.id}", partner, work.ifMatch(), "written_off").status shouldBe 200
        create("invoices", partner, mapOf("clientId" to client, "period" to "2026-11", "lines" to workLine(work)))
            .body!!["errors"][0]["code"]
            .asText() shouldBe "not_open"
    }
}
