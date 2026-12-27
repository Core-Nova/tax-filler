package bg.taxfiller.accounting.vat

import bg.taxfiller.accounting.AccountingTestBase
import bg.taxfiller.accounting.Answer
import bg.taxfiller.accounting.FakeVatEngine
import bg.taxfiller.accounting.Member
import bg.taxfiller.accounting.model.EngineRefusedException
import bg.taxfiller.accounting.model.vat.EngineNote
import bg.taxfiller.accounting.model.vat.EntryFields
import bg.taxfiller.accounting.model.vat.Ledger
import bg.taxfiller.accounting.model.vat.LedgerRow
import bg.taxfiller.accounting.model.vat.PostingProposal
import bg.taxfiller.accounting.model.vat.ProposedRow
import bg.taxfiller.accounting.model.vat.ReadFiles
import bg.taxfiller.accounting.someone
import io.kotest.matchers.collections.shouldContainExactly
import io.kotest.matchers.collections.shouldContainExactlyInAnyOrder
import io.kotest.matchers.shouldBe
import org.junit.jupiter.api.Test
import java.math.BigDecimal
import java.time.LocalDate
import java.time.YearMonth

/** Files of another program and confirmed documents become entries; tax-engine reads and proposes, a person decides. */
class ImportAndPostingTest : AccountingTestBase() {
    private val month = YearMonth.of(2026, 3)

    private fun row(
        ledger: Ledger,
        number: String,
    ) = EntryFields(
        ledger = ledger,
        documentType = "01",
        documentNumber = number,
        documentDate = LocalDate.of(2026, 3, 3),
        partnerId = "BG000000000",
        partnerName = "Примерен партньор",
        amounts = mapOf("11" to BigDecimal("10")),
    )

    private fun files(vararg rows: EntryFields) =
        ReadFiles(
            month,
            "EUR",
            "BG000000000",
            rows.mapIndexed {
                    i,
                    it,
                ->
                LedgerRow(i + 1, null, it)
            },
            mapOf("01" to BigDecimal("10.00")),
            emptyList(),
        )

    private fun import(
        who: Member,
        period: String,
        content: String = "AAAA",
    ): Answer =
        post(
            "vat/periods/$period/imports",
            who,
            mapOf(
                "files" to listOf(mapOf("name" to "prodagbi.txt", "contentBase64" to content)),
            ),
        )

    @Test
    fun `imported rows are ready, those already there are drafts, and one package is read once`() {
        val who = accountant(newFirm())
        val period = newPeriod(who)
        readyEntry(who, period.id, mapOf("documentNumber" to "1"))
        engine.readFiles = files(row(Ledger.SALES, "0001"), row(Ledger.SALES, "2"), row(Ledger.PURCHASES, "1"))
        val imported = import(who, period.id)
        imported.status shouldBe 201
        imported.body!!["entries"].asInt() shouldBe 3
        imported.body["duplicates"].asInt() shouldBe 1
        imported.body["declaredCells"]["01"].asText() shouldBe "10.00"
        val entries = get("vat/entries?period=${period.id}&source=import", who).body!!
        entries["counts"]["ready"].asInt() shouldBe 2
        entries["counts"]["draft"].asInt() shouldBe 1
        entries["items"][0]["data"]["importId"].asText() shouldBe imported.id
        import(who, period.id).code shouldBe "duplicate"
        get("vat/periods/${period.id}/history", who).body!!["items"][0]["changes"][0].asText() shouldBe "entries"
    }

    @Test
    fun `files of another month, another VAT number or an unknown name are refused`() {
        val who = accountant(newFirm())
        val period = newPeriod(who)
        engine.readFiles = files().copy(month = month.plusMonths(1))
        import(who, period.id).body!!["errors"][0]["code"].asText() shouldBe "other_period"
        engine.readFiles = files().copy(vatNumber = "BG000000001")
        import(who, period.id).body!!["errors"][0]["code"].asText() shouldBe "other_vat_number"
        engine.readFiles = files(row(Ledger.SALES, "1"), row(Ledger.SALES, "2").copy(amounts = mapOf("11" to BigDecimal("1.005"))))
        import(who, period.id).body!!["errors"][0]["code"].asText() shouldBe "invalid_row"
        get("vat/entries?period=${period.id}", who).body!!["items"].size() shouldBe 0
        engine.failWith = EngineRefusedException("vat_file_unknown")
        val refused = import(who, period.id)
        refused.status shouldBe 422
        refused.code shouldBe "vat_file_unknown"
    }

    private fun proposal(vararg rows: ProposedRow) =
        PostingProposal("EUR", "2026.1", rows.toList(), true, true, listOf(EngineNote("supply_kind", FakeVatEngine.TEXT)))

    private fun proposed(
        ledger: Ledger,
        verify: Boolean = false,
        at: YearMonth = month,
    ) = ProposedRow(row(ledger, "77"), at, listOf(FakeVatEngine.TEXT), listOf("чл. 82"), verify)

    private fun document(id: String = someone()): Map<String, Any?> =
        mapOf(
            "documentId" to id,
            "documentVersion" to 1,
            "kind" to "INVOICE",
            "side" to "BUYER",
            "documentNumber" to "77",
            "documentDate" to "2026-03-03",
            "partner" to mapOf("country" to "DE", "vatNumber" to "DE000000000"),
            "lines" to listOf(mapOf("base" to "10.00")),
        )

    @Test
    fun `a document becomes one draft per proposed row, with the reasons a person must look at`() {
        val who = accountant(newFirm())
        val period = newPeriod(who)
        engine.proposal = proposal(proposed(Ledger.PURCHASES, verify = true), proposed(Ledger.SALES, at = month.minusMonths(1)))
        val path = "vat/periods/${period.id}/postings"
        val body = document()
        post(path, who, body + ("dryRun" to true)).body!!["entries"].size() shouldBe 0
        get("vat/entries?period=${period.id}", who).body!!["items"].size() shouldBe 0
        val key = someone()
        val posted = create(path, who, body, key)
        posted.status shouldBe 200
        posted.body!!["protocolRequired"].asBoolean() shouldBe true
        val entries = posted.body["entries"]
        entries.map { it["data"]["needsPerson"].map { reason -> reason.asText() } } shouldContainExactlyInAnyOrder
            listOf(listOf("supply_kind", "unconfirmed_rule"), listOf("supply_kind", "other_period"))
        entries.map { it["status"]["key"].asText() }.distinct() shouldContainExactly listOf("draft")
        create(path, who, body, key).body!!["entries"].map { it["id"].asText() } shouldContainExactly entries.map { it["id"].asText() }
        create(path, who, body).code shouldBe "duplicate_entry"
        val id = entries[0]["id"].asText()
        val bulk = mapOf("action" to "mark_ready", "ids" to listOf(id))
        post("vat/periods/${period.id}/entries/bulk", who, bulk).body!!["results"][0]["problem"].asText() shouldBe "needs_person"
        move("vat/entries/$id", who, "\"1\"", "ready").body!!["data"]["needsPerson"].size() shouldBe 0
    }

    @Test
    fun `a document tax-engine has no rows for makes no entry`() {
        val who = accountant(newFirm())
        val period = newPeriod(who)
        engine.proposal = proposal()
        val posted = create("vat/periods/${period.id}/postings", who, document())
        posted.body!!["entries"].size() shouldBe 0
        posted.body["needsPerson"].asBoolean() shouldBe true
        create("vat/periods/${period.id}/postings", who, document() + ("side" to "nobody")).status shouldBe 400
    }
}
