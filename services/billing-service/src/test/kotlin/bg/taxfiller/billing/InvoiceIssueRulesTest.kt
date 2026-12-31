package bg.taxfiller.billing

import io.kotest.matchers.collections.shouldContainExactly
import io.kotest.matchers.shouldBe
import org.junit.jupiter.api.Test
import java.time.LocalDate
import java.time.YearMonth

/**
 * V50: what a firm's invoice must state when it is issued: both parties (copied onto it), the ground for no VAT, the date of
 * the tax event, and the currency of the issue date. Made-up names, addresses and numbers only.
 */
class InvoiceIssueRulesTest : BillingTestBase() {
    private val firmDetails =
        mapOf("name" to "Example Accounting Ltd", "address" to "1 Example Street", "identificationNumber" to "000000000")

    private fun line(vararg more: Pair<String, String>) = mapOf("description" to "Example service", "unitPrice" to "100.00", *more)

    private fun draft(
        who: Member,
        period: YearMonth,
        lines: List<Map<String, Any>> = listOf(line()),
        more: Map<String, Any> = emptyMap(),
    ): Answer =
        create("invoices", who, mapOf("clientId" to someone(), "period" to period.toString(), "lines" to lines) + more)
            .also { it.status shouldBe 201 }

    private fun thisMonth(): YearMonth = YearMonth.from(sofiaToday())

    private fun missing(answer: Answer): List<String> = answer.body!!["missing"].map { it.asText() }

    @Test
    fun `nothing is issued until the firm has stated its details, and no number is used up by a refusal`() {
        val firm = newFirm()
        val owner = member(firm, "partner")
        val invoice = newInvoice(owner)
        val refused = issueWith(invoice, owner, issueInput())
        refused.status shouldBe 422
        refused.code shouldBe "issuer_details_missing"
        missing(refused) shouldContainExactly listOf("name", "address", "identificationNumber", "vatRegistered")
        put("settings", owner, mapOf("issuer" to firmDetails, "vatRegistered" to true)).status shouldBe 200
        missing(issueWith(invoice, owner, issueInput())) shouldContainExactly listOf("vatNumber")
        put("settings", owner, mapOf("issuer" to firmDetails + ("vatNumber" to "BG000000000"))).status shouldBe 200
        issue(invoice, owner).body!!["data"]["number"].asText() shouldBe "0000000001"
    }

    @Test
    fun `the client's details come from the draft or the request, and a private person needs no number`() {
        val partner = partner(newFirm())
        val bare = newInvoice(partner)
        val refused = issueWith(bare, partner, mapOf("taxEventDate" to sofiaToday().toString()))
        refused.code shouldBe "recipient_details_missing"
        missing(refused) shouldContainExactly listOf("name", "address", "identificationNumber")
        val person = mapOf("name" to "Example Person", "address" to "3 Example Lane", "individual" to true)
        issueWith(bare, partner, mapOf("taxEventDate" to sofiaToday().toString(), "recipient" to person)).status shouldBe 200
        val stated = draft(partner, thisMonth(), more = mapOf("recipient" to CLIENT))
        val issued = issueWith(stated, partner, emptyMap())
        issued.status shouldBe 200
        issued.body!!["data"]["recipient"]["identificationNumber"].asText() shouldBe "111111111"
        val bad = issueWith(newInvoice(partner), partner, issueInput() + ("recipient" to CLIENT + ("vatNumber" to "not one")))
        bad.code shouldBe "validation_failed"
        bad.body!!["errors"][0]["field"].asText() shouldBe "recipient.vatNumber"
    }

    @Test
    fun `an issued invoice keeps the parties as they were`() {
        val firm = newFirm()
        val partner = partner(firm)
        val issued = issue(newInvoice(partner), partner)
        issued.body!!["data"]["issuer"]["vatNumber"].asText() shouldBe "BG000000000"
        val moved = firmDetails + mapOf("address" to "9 New Address", "vatNumber" to "BG000000000")
        put("settings", partner, mapOf("issuer" to moved)).status shouldBe 200
        val after = get("invoices/${issued.id}", partner)
        after.body!!["data"] shouldBe issued.body["data"]
        after.version shouldBe issued.version
        issue(newInvoice(partner), partner).body!!["data"]["issuer"]["address"].asText() shouldBe "9 New Address"
        put("settings", accountant(firm), mapOf("issuer" to firmDetails)).status shouldBe 403
        get("settings", partner).body!!["issuer"]["address"].asText() shouldBe "9 New Address"
        put("settings", partner, mapOf("issuer" to firmDetails + ("vatNumber" to "x"))).code shouldBe "validation_failed"
    }

    @Test
    fun `a firm that is not registered charges no VAT and writes the ground`() {
        val firm = newFirm()
        val partner = partner(firm)
        val withVat = newInvoice(partner)
        put("settings", partner, mapOf("vatRegistered" to false)).status shouldBe 200
        val late = issueWith(withVat, partner, issueInput())
        late.code shouldBe "vat_not_registered"
        late.body!!["lines"].map { it.asInt() } shouldContainExactly listOf(0)
        val body = mapOf("clientId" to someone(), "period" to thisMonth().toString(), "lines" to listOf(line("vatRate" to "20")))
        create("invoices", partner, body).body!!["errors"][0]["code"].asText() shouldBe "vat_not_registered"
        val plain = newInvoice(partner)
        plain.body!!["data"]["lines"][0]["vatRate"].asText() shouldBe "0"
        plain.body["data"]["total"]["amount"].asText() shouldBe "100.00"
        issueWith(plain, partner, issueInput()).code shouldBe "no_vat_reason_required"
        put("settings", partner, mapOf("noVatReason" to "Example ground")).body!!["noVatReason"].asText() shouldBe "Example ground"
        val data = issue(plain, partner).body!!["data"]
        data["lines"][0]["noVatReason"].asText() shouldBe "Example ground"
        data["issuer"].has("vatNumber") shouldBe false
        put("settings", partner, mapOf("noVatReason" to "")).body!!.has("noVatReason") shouldBe false
    }

    @Test
    fun `a line at 0 percent of a registered firm names its own ground`() {
        val partner = partner(newFirm())
        val silent = newInvoice(partner, lines = listOf(line(), line("vatRate" to "0")))
        val refused = issueWith(silent, partner, issueInput())
        refused.status shouldBe 422
        refused.code shouldBe "no_vat_reason_required"
        refused.body!!["lines"].map { it.asInt() } shouldContainExactly listOf(1)
        val stated = newInvoice(partner, lines = listOf(line("vatRate" to "0", "noVatReason" to "Example ground")))
        issue(stated, partner).body!!["data"]["lines"][0]["noVatReason"].asText() shouldBe "Example ground"
        val charged = newInvoice(partner, lines = listOf(line("noVatReason" to "Example ground")))
        charged.body!!["data"]["lines"][0].has("noVatReason") shouldBe false
    }

    @Test
    fun `once the billed period is over the tax event date is asked for`() {
        val partner = partner(newFirm())
        val client = mapOf("recipient" to CLIENT)
        val over = draft(partner, thisMonth().minusMonths(1))
        val refused = issueWith(over, partner, client)
        refused.status shouldBe 422
        refused.code shouldBe "tax_event_date_required"
        val running = issueWith(draft(partner, thisMonth()), partner, client)
        running.body!!["data"]["taxEventDate"].asText() shouldBe sofiaToday().toString()
        running.body["data"].has("warnings") shouldBe false
        val onDraft = draft(partner, thisMonth().minusMonths(1), more = mapOf("taxEventDate" to sofiaToday().toString()))
        issueWith(onDraft, partner, client).status shouldBe 200
    }

    @Test
    fun `five days after the tax event pass without a warning, the sixth has one`() {
        val partner = partner(newFirm())
        val today = sofiaToday()
        val inTime = issueWith(newInvoice(partner), partner, issueInput(today.minusDays(5)))
        inTime.body!!["data"].has("warnings") shouldBe false
        val late = issueWith(newInvoice(partner), partner, issueInput(today.minusDays(6)))
        late.status shouldBe 200
        late.body!!["data"]["warnings"].map { it.asText() } shouldContainExactly listOf("issued_late")
        late.body["data"]["taxEventDate"].asText() shouldBe today.minusDays(6).toString()
    }

    @Test
    fun `a tax event in the future, far before the period or not a date is refused`() {
        val partner = partner(newFirm())
        val period = thisMonth().minusMonths(1)
        val invoice = draft(partner, period)
        taxEventCode(invoice, partner, sofiaToday().plusDays(1)) shouldBe "in_future"
        taxEventCode(invoice, partner, period.atDay(1).minusMonths(12).minusDays(1)) shouldBe "too_early"
        val text = issueWith(invoice, partner, issueInput() + ("taxEventDate" to "yesterday"))
        text.body!!["errors"][0]["field"].asText() shouldBe "input.taxEventDate"
        issueWith(invoice, partner, issueInput(period.atDay(1).minusMonths(12))).status shouldBe 200
    }

    private fun taxEventCode(
        invoice: Answer,
        who: Member,
        date: LocalDate,
    ): String {
        val refused = issueWith(invoice, who, issueInput(date))
        refused.status shouldBe 400
        return refused.body!!["errors"][0]["code"].asText()
    }

    @Test
    fun `a draft opened in leva stays in leva until it is issued in euro at the fixed rate`() {
        val firm = newFirm()
        val partner = partner(firm)
        val lines = listOf(line("quantity" to "2"), mapOf("description" to "Copies", "quantity" to "100", "unitPrice" to "0.10"))
        val draft = draft(partner, YearMonth.of(2025, 12), lines)
        openedInLeva(firm, draft.id)
        val edited = patch("invoices/${draft.id}", partner, draft.ifMatch(), mapOf("note" to "Example"))
        edited.body!!["data"]["currency"].asText() shouldBe "BGN"
        val fee = engagements.add("10.00", currency = "EUR")
        val withEuro = mapOf("lines" to listOf(mapOf("engagementId" to fee.toString())))
        patch("invoices/${draft.id}", partner, edited.ifMatch(), withEuro).body!!["errors"][0]["code"].asText() shouldBe "wrong_currency"
        val data = issue(edited, partner).body!!["data"]
        data["currency"].asText() shouldBe "EUR"
        data["lines"].map { it["net"].asText() } shouldContainExactly listOf("102.26", "5.11")
        data["lines"].map { it["vat"].asText() } shouldContainExactly listOf("20.45", "1.02")
        data["net"]["amount"].asText() shouldBe "107.37"
        data["vat"]["amount"].asText() shouldBe "21.47"
        data["total"]["amount"].asText() shouldBe "128.84"
        data["paid"]["currency"].asText() shouldBe "EUR"
        data["original"]["currency"].asText() shouldBe "BGN"
        data["original"]["total"].asText() shouldBe "252.00"
    }

    @Test
    fun `work done in 2025 is billed in euro at the fixed rate`() {
        val partner = partner(newFirm())
        val client = someone()
        val leva =
            mapOf(
                "clientId" to client,
                "description" to "Example extra work",
                "workDate" to "2025-12-10",
                "amount" to mapOf("amount" to "195.58", "currency" to "BGN"),
            )
        val work = create("extra-work", partner, leva).also { it.status shouldBe 201 }
        val invoice = newInvoice(partner, client, listOf(mapOf("extraWorkId" to work.id)))
        invoice.body!!["data"]["lines"][0]["unitPrice"].asText() shouldBe "100.00"
        invoice.body["data"]["currency"].asText() shouldBe "EUR"
    }

    /** Draft [id] as the year before the changeover left it: the same figures, in leva. */
    private fun openedInLeva(
        firm: String,
        id: String,
    ) {
        inFirm(firm) {
            jdbc
                .sql("update invoice set data = replace(data::text, '\"EUR\"', '\"BGN\"')::jsonb where firm_id = ?::uuid and id = ?::uuid")
                .params(firm, id)
                .update()
        }
    }
}
