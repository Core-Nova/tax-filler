package bg.taxfiller.accounting.books

import bg.taxfiller.accounting.Answer
import bg.taxfiller.accounting.Member
import bg.taxfiller.accounting.model.payroll.AccountSum
import bg.taxfiller.accounting.someone
import io.kotest.matchers.collections.shouldContain
import io.kotest.matchers.collections.shouldContainExactly
import io.kotest.matchers.collections.shouldContainExactlyInAnyOrder
import io.kotest.matchers.shouldBe
import org.junit.jupiter.api.Test
import java.math.BigDecimal

/** Posting proposals: drafts from VAT entries and payroll months by rules a company can change. Nobody but a person posts. */
class ProposalTest : BooksTestBase() {
    private fun proposed(answer: Answer): Answer {
        answer.status shouldBe 200
        return answer
    }

    private fun ready(
        who: Member,
        company: Company,
        vararg entries: Map<String, Any?>,
    ): Pair<Answer, List<Answer>> {
        val period = newPeriod(who, entityId = company.entityId)
        return period to entries.map { readyEntry(who, period.id, it) }
    }

    private val purchase =
        mapOf("ledger" to "purchases", "partnerName" to "Примерен доставчик", "amounts" to mapOf("10" to "50.00", "11" to "10.00"))

    @Test
    fun `a VAT month becomes one balanced draft per ready entry, and only once`() {
        val who = accountant(newFirm())
        val company = company(who)
        val (period, entries) = ready(who, company, emptyMap(), purchase)
        newEntry(who, period.id)
        val request = mapOf("vatPeriodId" to period.id)
        val answer = proposed(propose(who, company, "vat_entry", request))
        val drafts = answer.body!!["entries"].toList()
        drafts.map { it["status"]["key"].asText() }.distinct() shouldContainExactly listOf("draft")
        drafts.map(::lines) shouldContainExactlyInAnyOrder
            listOf(
                listOf("411 120.00 0.00", "703 0.00 100.00", "4532 0.00 20.00"),
                listOf("602 50.00 0.00", "4531 10.00 0.00", "401 0.00 60.00"),
            )
        val sale = drafts.first { it["data"]["origin"]["rule"].asText() == "vat_sale" }["data"]
        sale["origin"]["ref"].asText() shouldBe entries[0].id
        sale["origin"]["reasons"].map { it["key"].asText() } shouldContain "rule_unconfirmed"
        sale["origin"]["ruleName"]["bg"].asText() shouldBe "Продажба по дневника за ДДС"
        sale["entryDate"].asText() shouldBe "2026-03-10"
        sale["lines"][0]["partnerId"].asText() shouldBe "BG000000000"
        val again = proposed(propose(who, company, "vat_entry", request))
        again.body!!["entries"].size() shouldBe 0
        again.skipped() shouldContainExactly listOf("already_posted", "already_posted")
    }

    @Test
    fun `a credit note exchanges the sides, and a column without a rule is left to a person`() {
        val who = accountant(newFirm())
        val company = company(who)
        val note = mapOf("documentType" to "03", "amounts" to mapOf("11" to "-100.00", "12" to "-20.00"))
        val yearly = purchase + ("amounts" to mapOf("14" to "10.00"))
        val (_, entries) = ready(who, company, note, yearly)
        val draftOnly = newEntry(who, entries[0].body!!["data"]["periodId"].asText())
        val answer = proposed(propose(who, company, "vat_entry", mapOf("refs" to entries.map { it.id } + draftOnly.id)))
        lines(answer.body!!["entries"].single()) shouldContainExactly listOf("411 0.00 120.00", "703 100.00 0.00", "4532 20.00 0.00")
        answer.skipped() shouldContainExactly listOf("column_not_covered", "not_ready")
        val stranger = company(who)
        propose(who, stranger, "vat_entry", mapOf("refs" to listOf(entries[0].id))).errors() shouldBe mapOf("refs" to "not_found")
    }

    @Test
    fun `tax with partial credit is split by the coefficient of the year, and waits for one when there is none`() {
        val who = accountant(newFirm())
        val partial = purchase + ("amounts" to mapOf("12" to "50.00", "13" to "10.01"))
        val credited = mapOf("documentType" to "03", "amounts" to mapOf("12" to "-50.00", "13" to "-10.01"))
        val entity = entity()
        val coefficients = listOf(mapOf("year" to 2025, "value" to "0.10"), mapOf("year" to 2026, "value" to "0.55"))
        newProfile(who, entity, mapOf("creditCoefficients" to coefficients))
        post("books/accounts/start", who, mapOf("entityId" to entity)).status shouldBe 200
        val company = Company(entity, "", emptyMap())
        val (_, entries) = ready(who, company, partial, purchase + credited)
        val drafts = proposed(propose(who, company, "vat_entry", mapOf("refs" to entries.map { it.id }))).body!!["entries"].toList()
        // 10.01 x 0.55 = 5.5055: a credit of 5.51, and 4.50 goes into the cost
        lines(drafts[0]) shouldContainExactly listOf("602 54.50 0.00", "4531 5.51 0.00", "401 0.00 60.01")
        lines(drafts[1]) shouldContainExactly listOf("602 0.00 54.50", "4531 0.00 5.51", "401 60.01 0.00")
        drafts[0]["data"]["origin"]["reasons"].map { it["key"].asText() } shouldContain "partial_credit"

        val without = company(who)
        val (_, waiting) = ready(who, without, partial)
        val answer = proposed(propose(who, without, "vat_entry", mapOf("refs" to listOf(waiting[0].id))))
        answer.skipped() shouldContainExactly listOf("coefficient_missing")
    }

    @Test
    fun `a company puts its own accounts in a rule, for once or for good, or switches it off`() {
        val who = accountant(newFirm())
        val company = company(who)
        val (_, entries) = ready(who, company, emptyMap(), emptyMap(), emptyMap())
        val once = mapOf("refs" to listOf(entries[0].id), "accounts" to mapOf("income" to company.account("702")))
        val chosen = proposed(propose(who, company, "vat_entry", once)).body!!["entries"].single()
        lines(chosen)[1] shouldBe "702 0.00 100.00"
        chosen["data"]["origin"]["reasons"].map { it["key"].asText() } shouldContain "account_chosen"

        val rule = "books/posting-rules/vat_sale"
        val change = mapOf("entityId" to company.entityId, "version" to 0, "accounts" to mapOf("income" to "701"))
        put(rule, who, change + ("accounts" to mapOf("income" to "999"))).errors() shouldBe mapOf("accounts.income" to "not_found")
        put(rule, who, change + ("accounts" to mapOf("x" to "701"))).errors() shouldBe mapOf("accounts.x" to "unknown_field")
        put(rule, who, change).body!!["version"].asInt() shouldBe 1
        put(rule, who, change).status shouldBe 409
        val own = proposed(propose(who, company, "vat_entry", mapOf("refs" to listOf(entries[1].id)))).body!!["entries"].single()
        lines(own)[1] shouldBe "701 0.00 100.00"

        put(rule, who, change + mapOf("version" to 1, "enabled" to false)).status shouldBe 200
        propose(who, company, "vat_entry", mapOf("refs" to listOf(entries[2].id))).skipped() shouldContainExactly listOf("rule_off")
        val rules = get("books/posting-rules?entityId=${company.entityId}", who).body!!["items"]
        rules.first { it["key"].asText() == "vat_sale" }["enabled"].asBoolean() shouldBe false
        rules.first { it["key"].asText() == "vat_purchase" }["accounts"]["supplier"].asText() shouldBe "401"
        val other = company(who)
        get("books/posting-rules?entityId=${other.entityId}", who).body!!["items"].map { it["enabled"].asBoolean() }.distinct() shouldBe
            listOf(true)
    }

    @Test
    fun `a rule asks for an account the chart has, and an entry taken back can be proposed again`() {
        val who = accountant(newFirm())
        val entity = entity()
        val profile = newProfile(who, entity)
        val bare = Company(entity, profile.id, emptyMap())
        val (_, entries) = ready(who, bare, emptyMap())
        val request = mapOf("refs" to listOf(entries[0].id))
        val missing = propose(who, bare, "vat_entry", request)
        missing.status shouldBe 422
        missing.code shouldBe "posting_account_missing"
        missing.body!!["account"].asText() shouldBe "411"
        post("books/accounts/start", who, mapOf("entityId" to entity))
        val draft = proposed(propose(who, bare, "vat_entry", request)).body!!["entries"].single()
        val posted = postEntry(who, draft["id"].asText())
        post("books/entries/${posted.id}/reversal", who, mapOf("reason" to "Грешка"), posted.ifMatch()).status shouldBe 201
        proposed(propose(who, bare, "vat_entry", request)).body!!["entries"].size() shouldBe 1
    }

    @Test
    fun `a closed payroll month becomes one balanced draft of sums, for people who may see payroll`() {
        val firm = newFirm()
        val who = accountant(firm)
        val employer = employer(who)
        post("books/accounts/start", who, mapOf("entityId" to employer.entityId)).status shouldBe 200
        val company = Company(employer.entityId, employer.profileId, accounts(who, employer.entityId))
        payrollEngine.accounts = listOf(AccountSum("social", BigDecimal("300.00")), AccountSum("health", BigDecimal("140.00")))
        val run = newRun(who, employer.entityId)
        compute(run.id, who).status shouldBe 200
        val request = mapOf("refs" to listOf(run.id))
        propose(who, company, "payroll_run", request).skipped() shouldContainExactly listOf("not_closed")
        closed(run.id, who, partner(firm))
        val draft = proposed(propose(who, company, "payroll_run", request)).body!!["entries"].single()["data"]
        draft["entryDate"].asText() shouldBe "2026-06-30"
        draft["lines"].map { "${it["accountCode"].asText()} ${it["debit"].asText()} ${it["credit"].asText()}" } shouldContainExactly
            listOf("604 2200.00 0.00", "605 220.00 0.00", "421 0.00 1980.00", "461 0.00 300.00", "463 0.00 140.00")
        draft["lines"].all { it["partnerName"].isNull } shouldBe true
        propose(who, company, "payroll_run", request).skipped() shouldContainExactly listOf("already_posted")
        propose(assistant(firm), company, "payroll_run", request).status shouldBe 403
    }

    @Test
    fun `a request must say what it is about, and the same key makes the drafts once`() {
        val who = accountant(newFirm())
        val company = company(who)
        val (period, _) = ready(who, company, emptyMap())
        propose(who, company, "manual", emptyMap()).errors() shouldBe mapOf("source" to "invalid")
        propose(who, company, "vat_entry", emptyMap()).errors() shouldBe mapOf("refs" to "required")
        propose(who, company, "depreciation", emptyMap()).errors() shouldBe mapOf("month" to "required")
        propose(who, company, "depreciation", mapOf("month" to "2026-03")).code shouldBe "nothing_to_post"
        val key = someone()
        val request = mapOf("vatPeriodId" to period.id)
        val first = proposed(propose(who, company, "vat_entry", request, key)).body!!["entries"].single()["id"]
        proposed(propose(who, company, "vat_entry", request, key)).body!!["entries"].single()["id"] shouldBe first
    }
}
