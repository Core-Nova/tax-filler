package bg.taxfiller.billing

import bg.taxfiller.messaging.BillingEvents
import io.kotest.matchers.collections.shouldContainExactly
import io.kotest.matchers.collections.shouldContainExactlyInAnyOrder
import io.kotest.matchers.shouldBe
import org.junit.jupiter.api.Test
import java.time.LocalDate
import java.time.ZoneId

/** Invoices: drafts and their lines, currency and VAT, permissions, isolation, numbering, issue, credit notes, history. */
class InvoiceTest : BillingTestBase() {
    private fun actions(answer: Answer): List<String> = answer.body!!["actions"].map { it["key"].asText() }

    private fun today(): LocalDate = LocalDate.now(ZoneId.of("Europe/Sofia"))

    @Test
    fun `a draft gets its lines priced, the currency of today and the totals`() {
        val partner = partner(newFirm())
        val lines =
            listOf(
                mapOf("description" to "Monthly bookkeeping", "unitPrice" to "100.00"),
                mapOf("description" to "Payroll", "quantity" to "3", "unitPrice" to "12.345", "vatRate" to "0"),
            )
        val draft = create("invoices", partner, mapOf("clientId" to someone(), "period" to "2026-11", "lines" to lines))
        draft.status shouldBe 400
        val ok = newInvoice(partner, lines = lines.mapIndexed { i, l -> if (i == 1) l + ("unitPrice" to "12.35") else l })
        val data = ok.body!!["data"]
        ok.body!!["status"]["key"].asText() shouldBe "draft"
        ok.etag shouldBe "\"1\""
        data["kind"].asText() shouldBe "invoice"
        data["currency"].asText() shouldBe "EUR"
        data["lines"][0]["net"].asText() shouldBe "100.00"
        data["lines"][0]["vat"].asText() shouldBe "20.00"
        data["lines"][0]["vatRate"].asText() shouldBe "20"
        data["lines"][1]["net"].asText() shouldBe "37.05"
        data["lines"][1]["vat"].asText() shouldBe "0.00"
        data["total"]["amount"].asText() shouldBe "157.05"
        data["vat"]["amount"].asText() shouldBe "20.00"
        data.has("number") shouldBe false
        actions(ok) shouldContainExactly listOf("issue", "edit", "delete")
    }

    @Test
    fun `a 2025 period billed now is in euro (V50), an unknown VAT rate or a line without price is refused`() {
        val partner = partner(newFirm())
        val euro = create("invoices", partner, mapOf("clientId" to someone(), "period" to "2025-12", "lines" to emptyList<Any>()))
        euro.body!!["data"]["currency"].asText() shouldBe "EUR"
        val rate = mapOf("description" to "Example", "unitPrice" to "10", "vatRate" to "7")
        val badRate = create("invoices", partner, mapOf("clientId" to someone(), "period" to "2026-11", "lines" to listOf(rate)))
        badRate.code shouldBe "validation_failed"
        badRate.body!!["errors"][0]["code"].asText() shouldBe "unknown_rate"
        val noPrice =
            create(
                "invoices",
                partner,
                mapOf(
                    "clientId" to someone(),
                    "period" to "2026-11",
                    "lines" to listOf(mapOf("description" to "x")),
                ),
            )
        noPrice.body!!["errors"][0]["field"].asText() shouldBe "lines[0].unitPrice"
    }

    @Test
    fun `an engagement line takes its fee from practice-service as the caller sees it`() {
        val partner = partner(newFirm())
        val engagement = engagements.add("150.00")
        val line = mapOf("engagementId" to engagement.toString(), "jobId" to someone())
        val invoice = newInvoice(partner, lines = listOf(line))
        val built = invoice.body!!["data"]["lines"][0]
        built["unitPrice"].asText() shouldBe "150.00"
        built["serviceKey"].asText() shouldBe "vat_monthly"
        built["description"].asText() shouldBe "vat_monthly 2026-11"
        val hidden =
            create(
                "invoices",
                partner,
                mapOf(
                    "clientId" to someone(),
                    "period" to "2026-11",
                    "lines" to listOf(mapOf("engagementId" to someone())),
                ),
            )
        hidden.body!!["errors"][0]["code"].asText() shouldBe "not_found"
        val leva = engagements.add("150.00", currency = "BGN")
        val converted =
            create(
                "invoices",
                partner,
                mapOf(
                    "clientId" to someone(),
                    "period" to "2026-11",
                    "lines" to listOf(mapOf("engagementId" to leva.toString())),
                ),
            )
        converted.body!!["data"]["lines"][0]["unitPrice"].asText() shouldBe "76.69"
        converted.body!!["data"]["currency"].asText() shouldBe "EUR"
    }

    @Test
    fun `a retry with the same key answers the first draft, another body with it is refused`() {
        val partner = partner(newFirm())
        val key = someone()
        val body = mapOf("clientId" to someone(), "period" to "2026-11", "lines" to emptyList<Any>())
        val first = create("invoices", partner, body, key)
        val again = create("invoices", partner, body, key)
        again.id shouldBe first.id
        create("invoices", partner, body + ("note" to "other"), key).code shouldBe "idempotency_key_reused"
        create("invoices", partner, body, "not-a-uuid").code shouldBe "validation_failed"
    }

    @Test
    fun `only a role with invoice rights reads or writes, another firm and a restricted client are 404`() {
        val firm = newFirm()
        val partner = partner(firm)
        val client = someone()
        val invoice = newInvoice(partner, client)
        val accountant = accountant(firm)
        get("invoices/${invoice.id}", accountant).status shouldBe 200
        create("invoices", accountant, mapOf("clientId" to client, "period" to "2026-11", "lines" to emptyList<Any>())).code shouldBe
            "partner_only"
        move("invoices/${invoice.id}", accountant, invoice.ifMatch(), "issued").code shouldBe "partner_only"
        get("invoices", member(firm, "reception")).status shouldBe 403
        get("invoices/${invoice.id}", partner(newFirm())).status shouldBe 404
        restrict(firm, client, someone())
        get("invoices/${invoice.id}", accountant).status shouldBe 404
        get("invoices?client=$client", accountant).body!!["items"].size() shouldBe 0
        get("invoices/${invoice.id}", partner).status shouldBe 200
    }

    @Test
    fun `a draft is edited at the version read, its client never changes, and is deleted`() {
        val partner = partner(newFirm())
        val invoice = newInvoice(partner)
        patch("invoices/${invoice.id}", partner, null, mapOf("note" to "x")).code shouldBe "if_match_required"
        val lines = listOf(mapOf("description" to "Annual accounts", "unitPrice" to "300.00"))
        val edited = patch("invoices/${invoice.id}", partner, invoice.ifMatch(), mapOf("lines" to lines, "number" to "0000000099"))
        edited.status shouldBe 200
        edited.version shouldBe 2
        edited.body!!["data"]["total"]["amount"].asText() shouldBe "360.00"
        edited.body!!["data"].has("number") shouldBe false
        patch("invoices/${invoice.id}", partner, invoice.ifMatch(), mapOf("note" to "y")).code shouldBe "record_changed"
        patch(
            "invoices/${invoice.id}",
            partner,
            edited.ifMatch(),
            mapOf("clientId" to someone()),
        ).body!!["errors"][0]["code"].asText() shouldBe
            "immutable"
        historyMoves("invoices/${invoice.id}", partner).size shouldBe 2
        delete("invoices/${invoice.id}", partner, edited.ifMatch()).status shouldBe 204
        get("invoices/${invoice.id}", partner).status shouldBe 404
    }

    @Test
    fun `issuing numbers, dates and locks the invoice and publishes the filed jobs it bills`() {
        val partner = partner(newFirm())
        val empty = create("invoices", partner, mapOf("clientId" to someone(), "period" to "2026-11", "lines" to emptyList<Any>()))
        move("invoices/${empty.id}", partner, empty.ifMatch(), "issued").code shouldBe "no_lines"
        val job = someone()
        val lines = listOf(mapOf("description" to "VAT return", "unitPrice" to "100.00", "jobId" to job))
        val first = issue(newInvoice(partner, lines = lines), partner)
        val second = issue(newInvoice(partner), partner)
        val data = first.body!!["data"]
        data["number"].asText() shouldBe "0000000001"
        second.body!!["data"]["number"].asText() shouldBe "0000000002"
        data["issueDate"].asText() shouldBe today().toString()
        data["taxEventDate"].asText() shouldBe today().toString()
        data["dueDate"].asText() shouldBe today().plusDays(14).toString()
        data["issuedBy"].asText() shouldBe partner.sub
        first.body!!["lock"]["reason"].asText() shouldBe "invoice_issued"
        actions(first) shouldContainExactly listOf("credit")
        patch("invoices/${first.id}", partner, first.ifMatch(), mapOf("note" to "x")).code shouldBe "record_locked"
        delete("invoices/${first.id}", partner, first.ifMatch()).body!!["reason"].asText() shouldBe "not_draft"
        move("invoices/${first.id}", partner, first.ifMatch(), "issued").code shouldBe "transition_not_allowed"
        val issued = outboxWhere(BillingEvents.FIRM_INVOICE_ISSUED, "invoiceId", first.id)
        issued.size shouldBe 1
        issued[0]["jobIds"].map { it.asText() } shouldContainExactly listOf(job)
        issued[0]["actorId"].asText() shouldBe partner.sub
        outboxWhere(BillingEvents.FIRM_INVOICE_ISSUED, "invoiceId", second.id)[0].has("jobIds") shouldBe false
        historyMoves("invoices/${first.id}", partner) shouldContainExactly listOf("issued", "-")
    }

    @Test
    fun `crediting needs a reason and the credit right, and issues a numbered credit note with negative amounts`() {
        val firm = newFirm()
        val partner = partner(firm)
        val issued = issue(newInvoice(partner), partner)
        move("invoices/${issued.id}", partner, issued.ifMatch(), "credited").body!!["errors"][0]["field"].asText() shouldBe "input.reason"
        move("invoices/${issued.id}", accountant(firm), issued.ifMatch(), "credited", mapOf("reason" to "x")).status shouldBe 403
        val credited = move("invoices/${issued.id}", partner, issued.ifMatch(), "credited", mapOf("reason" to "Wrong period"))
        credited.status shouldBe 200
        credited.body!!["status"]["key"].asText() shouldBe "credited"
        val noteId = credited.body!!["data"]["creditedBy"].asText()
        val note = get("invoices/$noteId", partner)
        val data = note.body!!["data"]
        data["kind"].asText() shouldBe "credit_note"
        data["creditOf"].asText() shouldBe issued.id
        data["number"].asText() shouldBe "0000000002"
        data["total"]["amount"].asText() shouldBe "-120.00"
        data["lines"][0]["net"].asText() shouldBe "-100.00"
        note.body!!["status"]["key"].asText() shouldBe "issued"
        actions(note) shouldBe emptyList()
        move("invoices/$noteId", partner, note.ifMatch(), "credited", mapOf("reason" to "x")).code shouldBe "transition_not_allowed"
        get("invoices?kind=credit_note", partner).body!!["items"].map { it["id"].asText() } shouldContainExactly listOf(noteId)
        val event = outboxWhere(BillingEvents.FIRM_INVOICE_CREDITED, "invoiceId", issued.id)
        event.size shouldBe 1
        event[0]["creditNoteId"].asText() shouldBe noteId
        get("invoices/${issued.id}/history", partner).body!!["items"][0]["note"].asText() shouldBe "Wrong period"
    }

    @Test
    fun `numbers have no gaps when many invoices are issued at once`() {
        val partner = partner(newFirm())
        val drafts = (1..8).map { newInvoice(partner) }
        val numbers =
            drafts
                .map { draft -> Thread { issue(draft, partner) }.also { it.start() } }
                .onEach { it.join() }
                .let { drafts.map { get("invoices/${it.id}", partner).body!!["data"]["number"].asText() } }
        numbers shouldContainExactlyInAnyOrder (1..8).map { it.toString().padStart(10, '0') }
    }

    @Test
    fun `lists filter, count, search numbers and refuse bad input`() {
        val partner = partner(newFirm())
        val client = someone()
        issue(newInvoice(partner, client), partner)
        newInvoice(partner, client)
        val page = get("invoices?client=$client&sort=-number", partner).body!!
        page["items"].size() shouldBe 2
        page["counts"]["draft"].asInt() shouldBe 1
        page["counts"]["issued"].asInt() shouldBe 1
        get("invoices?q=0000000001", partner).body!!["items"].size() shouldBe 1
        get("invoices?status=issued&period=2026-11", partner).body!!["items"].size() shouldBe 1
        get("invoices?limit=1", partner).body!!["nextCursor"].isTextual shouldBe true
        get("invoices?sort=amount", partner).code shouldBe "validation_failed"
        get("invoices?status=open", partner).code shouldBe "validation_failed"
        get("invoices?limit=0", partner).code shouldBe "validation_failed"
        get("invoices?client=nope", partner).code shouldBe "validation_failed"
    }
}
