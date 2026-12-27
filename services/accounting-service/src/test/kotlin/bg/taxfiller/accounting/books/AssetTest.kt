package bg.taxfiller.accounting.books

import bg.taxfiller.accounting.Answer
import bg.taxfiller.accounting.Member
import bg.taxfiller.accounting.model.books.AssetTaxCap
import bg.taxfiller.accounting.model.books.ConditionalRate
import io.kotest.matchers.collections.shouldContain
import io.kotest.matchers.collections.shouldContainExactly
import io.kotest.matchers.shouldBe
import org.junit.jupiter.api.Test
import java.math.BigDecimal

/** Fixed assets: two plans, monthly depreciation as a draft with what was missed, and the disposal. */
class AssetTest : BooksTestBase() {
    /** A computer of 1000.00 over 36 months from January 2026; its tax plan at the rate the test gives. */
    private fun asset(
        company: Company,
        number: String,
        fields: Map<String, Any?> = emptyMap(),
    ): Map<String, Any?> =
        mapOf(
            "entityId" to company.entityId,
            "inventoryNumber" to number,
            "name" to "Примерен компютър",
            "acquiredOn" to "2025-12-15",
            "cost" to "1000.00",
            "assetAccountId" to company.account("207"),
            "depreciationAccountId" to company.account("241"),
            "expenseAccountId" to company.account("603"),
            "accounting" to mapOf("from" to "2026-01", "months" to 36),
            "tax" to mapOf("category" to "TEST", "value" to "1000.00", "yearlyRate" to "50.00", "from" to "2026-01"),
        ) + fields

    private fun new(
        who: Member,
        body: Map<String, Any?>,
    ): Answer = create("books/assets", who, body).also { it.status shouldBe 201 }

    private fun depreciate(
        who: Member,
        company: Company,
        month: String,
    ): Answer = propose(who, company, "depreciation", mapOf("month" to month))

    @Test
    fun `an asset has a plan for the accounts and another for the tax, and the rate is said to be unchecked`() {
        val who = accountant(newFirm())
        val company = company(who)
        val asset = new(who, asset(company, "1"))
        val plan = get("books/assets/${asset.id}/plan", who).body!!
        plan["monthly"].asText() shouldBe "27.78"
        plan["accounting"].map { it["amount"].asText() } shouldContainExactly listOf("333.33", "333.34", "333.33")
        plan["accounting"].last()["left"].asText() shouldBe "0.00"
        plan["tax"].map { "${it["year"].asInt()} ${it["amount"].asText()}" } shouldContainExactly listOf("2026 500.00", "2027 500.00")
        plan["notChecked"].map { it["key"].asText() } shouldContainExactly listOf("tax_rate_cap")
        create("books/assets", who, asset(company, "1")).status shouldBe 409
        create("books/assets", who, asset(company, "2") + ("cost" to "0.00")).errors()["cost"] shouldBe "invalid"
        val sold = mapOf("disposal" to mapOf("on" to "2026-02-01", "reason" to "x"))
        create("books/assets", who, asset(company, "2") + sold).errors() shouldBe mapOf("disposal" to "by_transition")
    }

    @Test
    fun `a rate is compared with the highest one of its category`() {
        val who = accountant(newFirm())
        val company = company(who)
        val asset = new(who, asset(company, "1"))
        val plan = "books/assets/${asset.id}/plan"
        assetCaps.known = mapOf("TEST" to AssetTaxCap(BigDecimal("50"), "test"))
        get(plan, who).body!!.let { body ->
            body["notChecked"].size() shouldBe 0
            body["tax"].any { it["aboveCap"].asBoolean() } shouldBe false
        }
        assetCaps.asked!!.first shouldBe 2026
        assetCaps.known = mapOf("TEST" to AssetTaxCap(BigDecimal("30"), "test"))
        get(plan, who).body!!.let { body ->
            body["notChecked"].size() shouldBe 0
            body["tax"].first()["aboveCap"].asBoolean() shouldBe true
        }
        assetCaps.known = mapOf("TEST" to AssetTaxCap(BigDecimal("30"), "test", listOf(ConditionalRate(BigDecimal("50")))))
        val body = get(plan, who).body!!
        body["tax"].first()["aboveCap"].asBoolean() shouldBe false
        body["notChecked"].map { it["key"].asText() } shouldContainExactly listOf("tax_rate_condition")
        val year = get("books/year-figures?entityId=${company.entityId}&year=2026", who).body!!
        year["depreciation"]["notChecked"].map { it["key"].asText() } shouldContainExactly listOf("tax_rate_condition")
        assetCaps.asked shouldBe 2026..2026
    }

    @Test
    fun `a month's depreciation is one draft that catches up what was missed, and is never booked twice`() {
        val who = accountant(newFirm())
        val company = company(who)
        val asset = new(who, asset(company, "1"))
        new(who, asset(company, "2", mapOf("accounting" to null)))
        val january = depreciate(who, company, "2026-01").body!!["entries"].single()
        lines(january) shouldContainExactly listOf("603 27.78 0.00", "241 0.00 27.78")
        january["data"]["entryDate"].asText() shouldBe "2026-01-31"
        depreciate(who, company, "2026-01").code shouldBe "nothing_to_post"
        val march = depreciate(who, company, "2026-03").body!!["entries"].single()
        lines(march)[0] shouldBe "603 55.55 0.00"
        march["data"]["origin"]["reasons"].map { it["key"].asText() } shouldContain "caught_up"

        val current = get("books/assets/${asset.id}", who)
        patch("books/assets/${asset.id}", who, current.ifMatch(), mapOf("cost" to "900.00")).status shouldBe 400
        patch("books/assets/${asset.id}", who, current.ifMatch(), mapOf("name" to "Сървър")).status shouldBe 200
        delete("books/assets/${asset.id}", who, get("books/assets/${asset.id}", who).ifMatch()).code shouldBe "delete_not_allowed"

        val draft = get("books/entries/${march["id"].asText()}", who)
        delete("books/entries/${draft.id}", who, draft.ifMatch()).status shouldBe 204
        get("books/assets/${asset.id}/plan", who).body!!["booked"].asText() shouldBe "27.78"
        val posted = postEntry(who, january["id"].asText())
        post("books/entries/${posted.id}/reversal", who, mapOf("reason" to "Грешка"), posted.ifMatch()).status shouldBe 201
        get("books/assets/${asset.id}/plan", who).body!!["carrying"].asText() shouldBe "1000.00"
        lines(depreciate(who, company, "2026-03").body!!["entries"].single())[0] shouldBe "603 83.33 0.00"
    }

    @Test
    fun `a disposed asset leaves the books at its carrying amount once its depreciation is in them`() {
        val who = accountant(newFirm())
        val company = company(who)
        val asset = new(who, asset(company, "1"))
        val refs = mapOf("refs" to listOf(asset.id))
        propose(who, company, "asset_disposal", refs).skipped() shouldContainExactly listOf("wrong_state")
        val path = "books/assets/${asset.id}"
        move(path, who, asset.ifMatch(), "disposed", mapOf("disposedOn" to "2026-02-10")).errors() shouldBe
            mapOf("input.reason" to "required")
        val sold = move(path, who, asset.ifMatch(), "disposed", mapOf("disposedOn" to "2026-02-10", "reason" to "Продажба"))
        sold.status shouldBe 200
        propose(who, company, "asset_disposal", refs).skipped() shouldContainExactly listOf("depreciation_due")
        lines(depreciate(who, company, "2026-12").body!!["entries"].single())[0] shouldBe "603 55.56 0.00"
        val out = propose(who, company, "asset_disposal", refs).body!!["entries"].single()
        lines(out) shouldContainExactly listOf("241 55.56 0.00", "609 944.44 0.00", "207 0.00 1000.00")
        out["data"]["entryDate"].asText() shouldBe "2026-02-10"
        propose(who, company, "asset_disposal", refs).skipped() shouldContainExactly listOf("already_posted")
        move(path, who, sold.ifMatch(), "active").errors() shouldBe mapOf("to" to "in_use")
    }
}
