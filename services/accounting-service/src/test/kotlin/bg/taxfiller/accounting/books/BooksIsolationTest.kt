package bg.taxfiller.accounting.books

import bg.taxfiller.accounting.Member
import bg.taxfiller.accounting.someone
import io.kotest.assertions.withClue
import io.kotest.matchers.shouldBe
import org.junit.jupiter.api.Test

/** Who sees a company's books, what is left of them after an erasure, and that every table is bound to its firm. */
class BooksIsolationTest : BooksTestBase() {
    /** Something in every table of the books. */
    private fun fullBooks(
        who: Member,
        company: Company,
    ) {
        val entity = mapOf("entityId" to company.entityId)
        put("books/posting-rules/bank_fee", who, entity + mapOf("version" to 0, "accounts" to mapOf("other" to "629"))).status shouldBe 200
        val movement =
            mapOf("position" to 0, "bookingDate" to "2012-03-20", "amount" to "50.00", "currency" to "BGN", "reference" to "Плащане")
        val statement = mapOf("accountId" to company.account("503"), "statementId" to someone(), "movements" to listOf(movement))
        val invoice = posted(who, entryBody(company, "411", "703", date = "2012-03-10"))
        create("books/bank-movements", who, entity + statement).status shouldBe 200
        val id = get("books/bank-movements?entity=${company.entityId}", who).body!!["items"].single()["id"].asText()
        val items = listOf(mapOf("entryId" to invoice.id, "lineNo" to 1, "amount" to "50.00"))
        val version = get("books/bank-movements/$id", who).etag
        val match = create("books/bank-movements/$id/matches", who, mapOf("items" to items), someone(), version).body!!["matches"][0]
        postEntry(who, match["entryId"].asText())
        create("books/assets", who, entity + asset(company)).status shouldBe 201
        val month = mapOf("month" to "2012-03")
        postEntry(who, propose(who, company, "depreciation", month).body!!["entries"].single()["id"].asText())
        put("accounting-settings", who, mapOf("version" to 0, "requireApproval" to false)).status shouldBe 200
        val closing = month(who, company, "2012-03")
        books("months/${closing.id}", who, "checked").status shouldBe 200
        books("months/${closing.id}", who, "closed").status shouldBe 200
        create("books/years", who, entity + ("year" to 2012)).status shouldBe 201
    }

    private fun asset(company: Company) =
        mapOf(
            "inventoryNumber" to "1",
            "name" to "Примерна машина",
            "acquiredOn" to "2012-01-10",
            "cost" to "1200.00",
            "assetAccountId" to company.account("204"),
            "depreciationAccountId" to company.account("241"),
            "expenseAccountId" to company.account("603"),
            "accounting" to mapOf("from" to "2012-02", "months" to 12),
        )

    @Test
    fun `an erasure leaves nothing of the books, and no table shows another firm's rows`() {
        val firm = newFirm()
        val partner = partner(firm)
        val client = someone()
        val company = company(partner, entity(client))
        fullBooks(partner, company)
        TABLES.forEach { table ->
            withClue(table) {
                (count(table, firm) > 0) shouldBe true
                count(table, newFirm()) shouldBe 0
                count(table, null) shouldBe 0
            }
        }
        val path = "accounting-profiles/${company.profileId}/erasure"
        clientStatus(firm, client, "former", "2013-01-10T10:00:00Z")
        val dry = post(path, partner, emptyMap<String, Any>()).body!!
        dry["bookkeeping"]["entries"].asInt() shouldBe 3
        dry["bookkeeping"]["movements"].asInt() shouldBe 1
        dry["keepUntil"].asText() shouldBe "2023-12-31"
        (count("journal_entry", firm) > 0) shouldBe true
        post(path, partner, mapOf("dryRun" to false)).status shouldBe 200
        TABLES.forEach { table -> withClue(table) { count(table, firm) shouldBe 0 } }
        count("sealed_content", firm) shouldBe 0
        count("record_activity", firm) shouldBe 1
    }

    @Test
    fun `books of a later year keep the whole of them`() {
        val firm = newFirm()
        val partner = partner(firm)
        val client = someone()
        val company = company(partner, entity(client))
        posted(partner, entryBody(company, "501", "101", date = "2026-03-10"))
        clientStatus(firm, client, "former", "2013-01-10T10:00:00Z")
        val refused = post("accounting-profiles/${company.profileId}/erasure", partner, mapOf("dryRun" to false))
        refused.code shouldBe "retention_running"
        refused.body!!["keepUntil"].asText() shouldBe "2036-12-31"
    }

    @Test
    fun `a restricted company's books do not exist for people not assigned to it`() {
        val firm = newFirm()
        val assigned = accountant(firm)
        val client = someone()
        val company = company(assigned, entity(client))
        val entry = draft(assigned, entryBody(company, "501", "101"))
        val month = month(assigned, company)
        restrict(firm, client, assigned.sub)
        val other = accountant(firm)
        listOf("entries/${entry.id}", "accounts/${company.account("501")}", "months/${month.id}", "months/${month.id}/view").forEach {
            get("books/$it", other).status shouldBe 404
            get("books/$it", assigned).status shouldBe 200
        }
        listOf("trial-balance?entityId=${company.entityId}&from=2026-03", "open-items?entityId=${company.entityId}").forEach {
            get("books/$it", other).status shouldBe 404
            get("books/$it", assigned).status shouldBe 200
        }
        get("books/ledger?accountId=${company.account("501")}&from=2026-03", other).status shouldBe 404
        get("books/posting-rules?entityId=${company.entityId}", other).status shouldBe 404
        get("books/year-figures?entityId=${company.entityId}&year=2026", other).status shouldBe 404
        listOf("entries", "accounts", "months").forEach { get("books/$it", other).body!!["items"].size() shouldBe 0 }
        create("books/entries", other, entryBody(company, "501", "101")).status shouldBe 404
        propose(other, company, "depreciation", mapOf("month" to "2026-03")).status shouldBe 404
        get("books/entries/${entry.id}", contact(firm, client)).status shouldBe 403
        get("books/entries/${entry.id}", partner(newFirm())).status shouldBe 404
    }

    private companion object {
        val TABLES =
            listOf("book_account", "journal_entry", "journal_line", "item_settlement", "posting_rule_override", "bank_movement") +
                listOf("bank_match", "fixed_asset", "asset_depreciation", "book_month", "book_year", "book_snapshot")
    }
}
