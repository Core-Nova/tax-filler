package bg.taxfiller.accounting.books

import bg.taxfiller.accounting.Member
import io.kotest.assertions.throwables.shouldThrowAny
import io.kotest.matchers.collections.shouldContainExactly
import io.kotest.matchers.shouldBe
import org.junit.jupiter.api.Test
import java.util.UUID
import java.util.concurrent.Callable
import java.util.concurrent.Executors

/** Journal entries: balanced, numbered without gaps, never changed once posted, taken back by a new entry. */
class JournalTest : BooksTestBase() {
    @Test
    fun `an entry balances to the cent and every line stands on one side`() {
        val who = accountant(newFirm())
        val company = company(who)
        val cash = company.account("501")
        val capital = company.account("101")
        val body = entryBody(company, "501", "101")
        listOf(
            listOf(debit(cash, "100.00"), credit(capital, "99.99")) to ("lines" to "unbalanced"),
            listOf(debit(cash, "100.00")) to ("lines" to "required"),
            listOf(debit(cash, "100.00") + ("credit" to "1.00"), credit(capital, "99.00")) to ("lines[0]" to "one_side"),
            listOf(debit(cash, "0.001"), credit(capital, "0.001")) to ("lines[0].debit" to "invalid"),
            listOf(debit(cash, "-5.00"), credit(capital, "-5.00")) to ("lines[0].debit" to "invalid"),
            listOf(debit(UUID.randomUUID().toString(), "5.00"), credit(capital, "5.00")) to ("lines[0].accountId" to "not_found"),
        ).forEach { (lines, problem) ->
            val answer = create("books/entries", who, body + ("lines" to lines))
            answer.status shouldBe 400
            answer.errors()[problem.first] shouldBe problem.second
        }
    }

    @Test
    fun `a draft changes nothing, a posted entry has the next number and never changes`() {
        val who = accountant(newFirm())
        val company = company(who)
        val draft = draft(who, entryBody(company, "501", "101"))
        draft.body!!["data"]["number"].isNull shouldBe true
        draft.body["data"]["currency"].asText() shouldBe "EUR"
        turnover(who, company, "501") shouldBe null
        val edited = patch("books/entries/${draft.id}", who, draft.ifMatch(), mapOf("description" to "Внесен капитал"))
        edited.status shouldBe 200
        val posted = postEntry(who, draft.id)
        posted.body!!["data"]["number"].asInt() shouldBe 1
        posted.body["data"]["postedBy"].asText() shouldBe who.sub
        turnover(who, company, "501") shouldBe "100.00"
        patch("books/entries/${draft.id}", who, posted.ifMatch(), mapOf("description" to "x")).code shouldBe "record_locked"
        delete("books/entries/${draft.id}", who, posted.ifMatch()).code shouldBe "record_locked"
        posted.body["actions"].map { it["key"].asText() } shouldContainExactly listOf("reverse")
        shouldThrowAny { inFirm(who.firm) { jdbc.sql("update journal_line set debit = debit + 1 where debit > 0").update() } }
        shouldThrowAny { inFirm(who.firm) { jdbc.sql("delete from journal_entry").update() } }
    }

    @Test
    fun `the database refuses a line moved out of a posted entry and an entry that starts as posted`() {
        val who = accountant(newFirm())
        val company = company(who)
        val posted = posted(who, entryBody(company, "501", "101"))
        val draft = draft(who, entryBody(company, "501", "101", "7.00"))
        val move = "update journal_line set entry_id = ?::uuid, line_no = line_no + 10 where entry_id = ?::uuid"
        shouldThrowAny { inFirm(who.firm) { jdbc.sql(move).params(draft.id, posted.id).update() } }
        shouldThrowAny { inFirm(who.firm) { jdbc.sql(move).params(posted.id, draft.id).update() } }
        val copy =
            "insert into journal_entry (id, firm_id, client_id, entity_id, version, status, data, created_at, updated_at) " +
                "select gen_random_uuid(), firm_id, client_id, entity_id, 1, 'posted', " +
                "jsonb_set(data, '{number}', '99'), created_at, updated_at from journal_entry where id = ?::uuid"
        shouldThrowAny { inFirm(who.firm) { jdbc.sql(copy).param(posted.id).update() } }
    }

    private fun turnover(
        who: Member,
        company: Company,
        code: String,
    ): String? =
        get("books/trial-balance?entityId=${company.entityId}&from=2026-03", who)
            .body!!["rows"]
            .firstOrNull { it["code"].asText() == code }
            ?.get("turnover")
            ?.get("debit")
            ?.asText()

    @Test
    fun `numbers run without gaps within a year, whoever posts at the same time`() {
        val who = accountant(newFirm())
        val company = company(who)
        val drafts = (1..8).map { draft(who, entryBody(company, "501", "101", "$it.00")) }
        delete("books/entries/${drafts[0].id}", who, drafts[0].ifMatch()).status shouldBe 204
        val pool = Executors.newFixedThreadPool(4)
        val answers = pool.invokeAll(drafts.drop(1).map { Callable { move("books/entries/${it.id}", who, it.ifMatch(), "posted") } })
        pool.shutdown()
        answers.map { it.get().body!!["data"]["number"].asInt() }.sorted() shouldContainExactly (1..7).toList()
        val next = posted(who, entryBody(company, "501", "101", date = "2027-01-05"))
        next.body!!["data"]["number"].asInt() shouldBe 1
    }

    @Test
    fun `a posted entry is taken back once, by a posted mirror that settles its open items`() {
        val who = accountant(newFirm())
        val company = company(who)
        val invoice = invoice(who, company, Bill("1001"))
        val path = "books/entries/${invoice.id}/reversal"
        post(path, who, emptyMap<String, Any>(), invoice.ifMatch()).status shouldBe 400
        val early = mapOf("reason" to "Грешка", "date" to "2026-03-01")
        post(path, who, early, invoice.ifMatch()).errors() shouldBe mapOf("date" to "before_entry")
        val back = post(path, who, mapOf("reason" to "Грешен клиент", "date" to "2026-04-02"), invoice.ifMatch())
        back.status shouldBe 201
        back.body!!["data"]["reversalOf"].asText() shouldBe invoice.id
        back.body["data"]["number"].asInt() shouldBe 2
        lines(back.body) shouldContainExactly listOf("411 0.00 120.00", "703 120.00 0.00")
        val original = get("books/entries/${invoice.id}", who)
        original.body!!["data"]["reversedBy"].asText() shouldBe back.id
        post(path, who, mapOf("reason" to "Пак"), original.ifMatch()).code shouldBe "entry_reversed"
        post("books/entries/${back.id}/reversal", who, mapOf("reason" to "x"), back.ifMatch()).code shouldBe "entry_reversed"
        get("books/open-items?entityId=${company.entityId}&asOf=2026-04-30", who).body!!["partners"].size() shouldBe 0
        get("books/open-items?entityId=${company.entityId}&asOf=2026-03-31", who).body!!["receivable"].asText() shouldBe "120.00"
    }

    @Test
    fun `the same key makes one entry, and only typed sources are typed`() {
        val who = accountant(newFirm())
        val company = company(who)
        val key = UUID.randomUUID().toString()
        val body = entryBody(company, "501", "101")
        create("books/entries", who, body, key).id shouldBe create("books/entries", who, body, key).id
        create("books/entries", who, body + ("source" to "vat_entry")).errors() shouldBe mapOf("source" to "invalid")
        create("books/entries", who, body + ("source" to "import")).body!!["data"]["source"].asText() shouldBe "import"
        get("books/entries?entity=${company.entityId}&source=import", who).body!!["items"].size() shouldBe 1
        get("books/entries?entity=${company.entityId}&from=2026-04-01", who).body!!["items"].size() shouldBe 0
        get("books/entries?entity=${company.entityId}&from=april", who).errors() shouldBe mapOf("from" to "invalid")
        get("books/entries?account=${company.account("101")}&q=примерна", who).body!!["items"].size() shouldBe 2
    }
}
