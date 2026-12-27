package bg.taxfiller.accounting.books

import bg.taxfiller.accounting.Answer
import bg.taxfiller.accounting.Member
import io.kotest.matchers.collections.shouldContainAll
import io.kotest.matchers.collections.shouldContainExactly
import io.kotest.matchers.collections.shouldNotContain
import io.kotest.matchers.shouldBe
import org.junit.jupiter.api.Test
import java.math.BigDecimal

/** What the entries add up to, and the months and years they are closed by. */
class ClosingTest : BooksTestBase() {
    private fun checklist(view: Answer): List<String> = view.body!!["checklist"].map { it["point"]["key"].asText() }

    private fun approvalOff(who: Member) =
        put("accounting-settings", who, mapOf("version" to 0, "requireApproval" to false)).status shouldBe 200

    @Test
    fun `a trial balance has opening, turnover and closing that balance, and a ledger runs to the same sum`() {
        val who = accountant(newFirm())
        val company = company(who)
        posted(who, entryBody(company, "501", "101", "1000.00", "2026-01-10"))
        posted(who, entryBody(company, "602", "501", "40.00", "2026-03-05"))
        posted(who, entryBody(company, "602", "501", "60.00", "2026-03-31"))
        draft(who, entryBody(company, "602", "501", "500.00", "2026-03-31"))
        val balance = get("books/trial-balance?entityId=${company.entityId}&from=2026-02&to=2026-03", who).body!!
        balance["balanced"].asBoolean() shouldBe true
        balance["turnover"]["debit"].asText() shouldBe "100.00"
        val cash = balance["rows"].first { it["code"].asText() == "501" }
        cash["opening"]["debit"].asText() shouldBe "1000.00"
        cash["turnover"]["credit"].asText() shouldBe "100.00"
        cash["closing"]["debit"].asText() shouldBe "900.00"
        val path = "books/ledger?accountId=${company.account("501")}&from=2026-02&to=2026-03&limit=1"
        val first = get(path, who).body!!
        first["opening"]["debit"].asText() shouldBe "1000.00"
        first["items"].map { it["balance"].asText() } shouldContainExactly listOf("960.00")
        first["items"][0]["against"].map { it.asText() } shouldContainExactly listOf("602")
        val second = get("$path&cursor=${first["nextCursor"].asText()}", who).body!!
        second["items"].map { it["balance"].asText() } shouldContainExactly listOf("900.00")
        second["nextCursor"].isNull shouldBe true
        get("books/trial-balance?entityId=${company.entityId}&from=2025-12&to=2026-03", who).errors() shouldBe
            mapOf("from" to "other_currency")
        get("books/trial-balance?entityId=${company.entityId}", who).errors() shouldBe mapOf("from" to "required")
    }

    @Test
    fun `income and expense keep their balance until the year carries it to the result`() {
        val who = accountant(newFirm())
        val company = company(who)
        posted(who, entryBody(company, "602", "501", "40.00", "2026-12-05"))
        val next = get("books/trial-balance?entityId=${company.entityId}&from=2027-01", who).body!!
        next["rows"].map { it["code"].asText() } shouldContainExactly listOf("501", "602")
        val result = propose(who, company, "year_close", mapOf("year" to 2026)).body!!["entries"].single()
        postEntry(who, result["id"].asText())
        val carried = get("books/trial-balance?entityId=${company.entityId}&from=2027-01", who).body!!
        carried["rows"].map { it["code"].asText() } shouldContainExactly listOf("123", "501")
        carried["balanced"].asBoolean() shouldBe true
    }

    @Test
    fun `open items are grouped by partner and age`() {
        val who = accountant(newFirm())
        val company = company(who)
        invoice(who, company, Bill("1", "100.00", "Клиент А", "2026-03-20"))
        invoice(who, company, Bill("2", "50.00", "клиент а", "2026-06-30"))
        invoice(who, company, Bill("3", "25.00", "Клиент Б", "2026-01-01"))
        val items = get("books/open-items?entityId=${company.entityId}&asOf=2026-05-01", who).body!!
        items["receivable"].asText() shouldBe "175.00"
        items["partners"].size() shouldBe 2
        val first = items["partners"].first { it["total"].asText() == "150.00" }
        first["bands"]["to_60"].asText() shouldBe "100.00"
        first["bands"]["not_due"].asText() shouldBe "50.00"
        items["partners"].first { it["total"].asText() == "25.00" }["items"][0]["days"].asInt() shouldBe 120
    }

    @Test
    fun `a month closes in steps with two people, keeps a snapshot and refuses writes until it is reopened`() {
        val firm = newFirm()
        val who = accountant(firm)
        val second = partner(firm)
        val company = company(who)
        val entry = draft(who, entryBody(company, "501", "101"))
        val month = month(who, company)
        checklist(get("books/months/${month.id}/view", who)) shouldContainAll listOf("draft_entries")
        val early = books("months/${month.id}", who, "checked")
        early.status shouldBe 422
        early.code shouldBe "period_incomplete"
        postEntry(who, entry.id)
        checklist(get("books/months/${month.id}/view", who)) shouldContainExactly listOf("accounts_unconfirmed")
        books("months/${month.id}", who, "checked").status shouldBe 200
        create("books/entries", who, entryBody(company, "501", "101")).code shouldBe "record_locked"
        create("books/entries", who, entryBody(company, "501", "101", date = "2026-01-10")).code shouldBe "record_locked"
        books("months/${month.id}", who, "approved").code shouldBe "reviewer_must_differ"
        books("months/${month.id}", second, "approved").status shouldBe 200
        books("months/${month.id}", second, "closed").status shouldBe 200
        val snapshot = get("books/months/${month.id}/snapshots", who).body!!["items"].single()
        snapshot["checksum"].asText().length shouldBe 64
        snapshot["balance"]["turnover"]["debit"].asText() shouldBe "100.00"
        get("books/months/${month.id}/view", who).body!!["snapshotRevision"].asInt() shouldBe 1

        val posted = get("books/entries/${entry.id}", who)
        val reversal = "books/entries/${entry.id}/reversal"
        post(reversal, who, mapOf("reason" to "Грешка"), posted.ifMatch()).code shouldBe "record_locked"
        post(reversal, who, mapOf("reason" to "Грешка", "date" to "2026-04-01"), posted.ifMatch()).status shouldBe 201
        books("months/${month.id}", second, "open", mapOf("reason" to "Липсва фактура")).status shouldBe 200
        draft(who, entryBody(company, "501", "101"))
    }

    @Test
    fun `an earlier month is closed first and reopened last`() {
        val partner = partner(newFirm())
        approvalOff(partner)
        val company = company(partner)
        posted(partner, entryBody(company, "501", "101", date = "2026-02-10"))
        posted(partner, entryBody(company, "501", "101", date = "2026-03-10"))
        val march = month(partner, company, "2026-03")
        books("months/${march.id}", partner, "checked").body!!["missing"].map { it.asText() } shouldContainExactly listOf("previous_open")
        val february = month(partner, company, "2026-02")
        listOf(february, march).forEach {
            books("months/${it.id}", partner, "checked").status shouldBe 200
            books("months/${it.id}", partner, "closed").status shouldBe 200
        }
        books("months/${february.id}", partner, "open", mapOf("reason" to "x")).code shouldBe "later_period_closed"
        create("books/months", partner, mapOf("entityId" to company.entityId, "period" to "2026-01")).code shouldBe "later_period_closed"
        books("months/${march.id}", partner, "open", mapOf("reason" to "x")).status shouldBe 200
        books("months/${february.id}", partner, "open", mapOf("reason" to "x")).status shouldBe 200
        delete("books/months/${march.id}", partner, get("books/months/${march.id}", partner).ifMatch()).code shouldBe "delete_not_allowed"
    }

    @Test
    fun `a year carries its result over, asks a person for what it cannot know, closes and is filed`() {
        val partner = partner(newFirm())
        approvalOff(partner)
        val company = company(partner)
        posted(partner, entryBody(company, "411", "703", "1000.00", "2026-11-10"))
        posted(partner, entryBody(company, "602", "503", "300.00", "2026-11-12"))
        val figures = get("books/year-figures?entityId=${company.entityId}&year=2026", partner).body!!
        figures["result"].asText() shouldBe "700.00"
        figures["resultCarried"].asBoolean() shouldBe false
        val year = create("books/years", partner, mapOf("entityId" to company.entityId, "year" to 2026))
        year.body!!["data"]["period"].asText() shouldBe "2026"
        checklist(get("books/years/${year.id}/view", partner)) shouldContainAll
            listOf("months_open", "result_not_carried", "confirm_inventory")

        val carried = propose(partner, company, "year_close", mapOf("year" to 2026)).body!!["entries"].single()
        lines(carried) shouldContainExactly listOf("602 0.00 300.00", "703 1000.00 0.00", "123 0.00 700.00")
        postEntry(partner, carried["id"].asText())
        propose(partner, company, "year_close", mapOf("year" to 2026)).skipped() shouldContainExactly listOf("already_posted")
        val after = get("books/year-figures?entityId=${company.entityId}&year=2026", partner).body!!
        after["result"].asText() shouldBe "700.00"
        after["resultCarried"].asBoolean() shouldBe true
        val sides = after.money("assets") - after.money("liabilities") - after.money("equity")
        sides.compareTo(BigDecimal.ZERO) shouldBe 0

        books("years/${year.id}", partner, "checked").status shouldBe 422
        listOf("2026-11", "2026-12").map { month(partner, company, it) }.forEach {
            books("months/${it.id}", partner, "checked").status shouldBe 200
            books("months/${it.id}", partner, "closed").status shouldBe 200
        }
        val open = get("books/years/${year.id}", partner)
        patch("books/years/${year.id}", partner, open.ifMatch(), mapOf("confirmed" to listOf("x"))).status shouldBe 400
        val confirmed = patch("books/years/${year.id}", partner, open.ifMatch(), mapOf("confirmed" to listOf("confirm_inventory")))
        confirmed.body!!["data"]["confirmed"].map { it.asText() } shouldContainExactly listOf("confirm_inventory")
        checklist(get("books/years/${year.id}/view", partner)) shouldNotContain "confirm_inventory"
        books("years/${year.id}", partner, "checked").status shouldBe 200
        books("years/${year.id}", partner, "closed").status shouldBe 200
        val december = get("books/months?entity=${company.entityId}", partner).body!!["items"][0]["id"].asText()
        books("months/$december", partner, "open", mapOf("reason" to "x")).code shouldBe "later_period_closed"
        books("years/${year.id}", partner, "filed", filing()).status shouldBe 200
    }
}
