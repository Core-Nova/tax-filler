package bg.taxfiller.accounting.books

import bg.taxfiller.accounting.Answer
import bg.taxfiller.accounting.Member
import bg.taxfiller.accounting.someone
import io.kotest.matchers.collections.shouldContain
import io.kotest.matchers.collections.shouldContainExactly
import io.kotest.matchers.comparables.shouldBeGreaterThan
import io.kotest.matchers.shouldBe
import io.kotest.matchers.string.shouldNotContain
import org.junit.jupiter.api.Test

/** Bank movements: stored once, suggested for open items with a reason, matched in full or in part by a person, undone. */
class ReconciliationTest : BooksTestBase() {
    private fun movement(
        amount: String,
        position: Int = 0,
        fields: Map<String, Any?> = emptyMap(),
    ): Map<String, Any?> =
        mapOf(
            "position" to position,
            "bookingDate" to "2026-03-20",
            "amount" to amount,
            "currency" to "EUR",
            "counterpartyName" to "ПРИМЕРЕН КЛИЕНТ ООД",
            "reference" to "Плащане по фактура 0000001001",
        ) + fields

    private fun import(
        who: Member,
        company: Company,
        vararg movements: Map<String, Any?>,
        statement: String = someone(),
        account: String = "503",
    ): Answer {
        val head = mapOf("entityId" to company.entityId, "accountId" to company.account(account), "statementId" to statement)
        return create("books/bank-movements", who, head + ("movements" to movements.toList()))
    }

    private fun only(
        who: Member,
        company: Company,
        movement: Map<String, Any?>,
    ): String {
        import(who, company, movement).status shouldBe 200
        return get("books/bank-movements?entity=${company.entityId}&status=open", who).body!!["items"].single()["id"].asText()
    }

    private fun seen(
        who: Member,
        id: String,
    ): Answer = get("books/bank-movements/$id", who)

    private fun status(
        who: Member,
        id: String,
    ): String = seen(who, id).body!!["movement"]["status"]["key"].asText()

    private fun accept(
        who: Member,
        id: String,
        item: Answer,
        amount: String,
    ): Answer {
        val items = listOf(mapOf("entryId" to item.id, "lineNo" to 1, "amount" to amount))
        val body = mapOf("items" to items)
        return create("books/bank-movements/$id/matches", who, body, someone(), seen(who, id).etag)
    }

    @Test
    fun `a statement sent again adds nothing, and who paid is kept sealed`() {
        val who = accountant(newFirm())
        val company = company(who)
        val statement = someone()
        val first = import(who, company, movement("120.00"), movement("-5.00", 1), statement = statement)
        first.body!!["created"].asInt() shouldBe 2
        val again = import(who, company, movement("120.00"), movement("-5.00", 1), movement("7.00", 2), statement = statement)
        again.body!!["created"].asInt() shouldBe 1
        again.body["known"].asInt() shouldBe 2
        val stored = inFirm(who.firm) { jdbc.sql("select data::text from bank_movement").query(String::class.java).list() }
        stored.forEach {
            it shouldNotContain "ПРИМЕРЕН"
            it shouldNotContain "фактура"
        }
        val list = get("books/bank-movements?entity=${company.entityId}", who).body!!["items"]
        list[0]["data"]["counterpartyName"].asText() shouldBe "ПРИМЕРЕН КЛИЕНТ ООД"
        import(who, company, movement("1.00"), account = "411").errors() shouldBe mapOf("accountId" to "not_a_bank_account")
        import(who, company, movement("0.00")).errors() shouldBe mapOf("movements[0].amount" to "invalid")
        import(who, company, movement("1.00", fields = mapOf("currency" to "USD"))).errors() shouldBe
            mapOf("movements[0].bookAmount" to "required")
        import(who, company, movement("1.00"), movement("2.00")).errors() shouldBe mapOf("movements" to "duplicate_position")
    }

    @Test
    fun `suggestions come best first with their reasons, and nothing is matched by itself`() {
        val who = accountant(newFirm())
        val company = company(who)
        invoice(who, company, Bill("2002", partner = "Друг клиент ЕООД"))
        val fits = invoice(who, company, Bill("1001"))
        val id = only(who, company, movement("120.00"))
        val found = get("books/bank-movements/$id/suggestions", who).body!!["items"]
        found.size() shouldBe 2
        found[0]["item"]["entryId"].asText() shouldBe fits.id
        found[0]["score"].asInt() shouldBe 100
        found[0]["reasons"].map { it["key"].asText() } shouldContainExactly listOf("amount_equal", "reference", "partner", "due_date")
        found[0]["score"].asInt() shouldBeGreaterThan found[1]["score"].asInt()
        status(who, id) shouldBe "open"
        val out = import(who, company, movement("-120.00"))
        out.status shouldBe 200
        val paid =
            get("books/bank-movements?entity=${company.entityId}", who).body!!["items"].first {
                it.path("data").money("amount").signum() <
                    0
            }
        get("books/bank-movements/${paid["id"].asText()}/suggestions", who).body!!["items"].size() shouldBe 0
    }

    @Test
    fun `a payment settles an invoice in parts, and undoing opens both again`() {
        val who = accountant(newFirm())
        val company = company(who)
        val invoice = invoice(who, company, Bill("1001"))
        val half = only(who, company, movement("50.00"))
        accept(who, half, invoice, "60.00").errors()["items"] shouldBe "more_than_movement"
        accept(who, half, invoice, "20.00").status shouldBe 200
        status(who, half) shouldBe "partly"
        val done = accept(who, half, invoice, "30.00")
        done.body!!["movement"]["status"]["key"].asText() shouldBe "matched"
        done.body["left"].asText() shouldBe "0.00"
        done.body["matches"].size() shouldBe 2
        accept(who, half, invoice, "1.00").status shouldBe 400

        val match = done.body["matches"][1]
        val entry = match["entryId"].asText()
        val draft = get("books/entries/$entry", who)
        lines(draft.body!!) shouldContainExactly listOf("503 30.00 0.00", "411 0.00 30.00")
        delete("books/entries/$entry", who, draft.ifMatch()).code shouldBe "delete_not_allowed"
        val undone = post("books/bank-movements/$half/undo", who, mapOf("matchId" to match["id"].asText()), done.etag)
        undone.body!!["left"].asText() shouldBe "30.00"
        get("books/entries/$entry", who).status shouldBe 404
        val open = get("books/entries?entity=${company.entityId}&source=bank", who).body!!["items"].single()["id"].asText()
        postEntry(who, open)
        remaining(who, company) shouldBe "100.00"
    }

    private fun remaining(
        who: Member,
        company: Company,
    ): String = get("books/open-items?entityId=${company.entityId}&asOf=2026-03-31", who).body!!["receivable"].asText()

    @Test
    fun `undoing a posted match reverses its entry`() {
        val who = accountant(newFirm())
        val company = company(who)
        val invoice = invoice(who, company, Bill("1001"))
        val id = only(who, company, movement("120.00"))
        val match = accept(who, id, invoice, "120.00").body!!["matches"][0]
        val entry = postEntry(who, match["entryId"].asText())
        remaining(who, company) shouldBe "0.00"
        val settled =
            post("books/entries/${invoice.id}/reversal", who, mapOf("reason" to "x"), get("books/entries/${invoice.id}", who).ifMatch())
        settled.code shouldBe "entry_settled"
        post("books/entries/${entry.id}/reversal", who, mapOf("reason" to "x"), entry.ifMatch()).code shouldBe "entry_settled"
        val undone = post("books/bank-movements/$id/undo", who, mapOf("matchId" to match["id"].asText()), seen(who, id).etag)
        undone.status shouldBe 200
        undone.body!!["movement"]["status"]["key"].asText() shouldBe "open"
        get("books/entries/${entry.id}", who).body!!["data"]["reversedBy"].isTextual shouldBe true
        remaining(who, company) shouldBe "120.00"
        accept(who, id, invoice, "120.00").status shouldBe 200
    }

    @Test
    fun `a fee is posted by its rule, a movement the books do not need is set aside`() {
        val who = accountant(newFirm())
        val company = company(who)
        val fee = only(who, company, movement("-3.50", fields = mapOf("counterpartyName" to null)))
        val answer = propose(who, company, "bank", mapOf("refs" to listOf(fee), "rule" to "bank_fee"))
        lines(answer.body!!["entries"].single()) shouldContainExactly listOf("629 3.50 0.00", "503 0.00 3.50")
        status(who, fee) shouldBe "matched"
        propose(who, company, "bank", mapOf("refs" to listOf(fee))).skipped() shouldContainExactly listOf("already_posted")
        val transfer = only(who, company, movement("10.00"))
        propose(who, company, "bank", mapOf("refs" to listOf(transfer), "rule" to "bank_fee")).errors() shouldBe mapOf("rule" to "invalid")
        val ignored = move("books/bank-movements/$transfer", who, seen(who, transfer).etag, "ignored")
        ignored.body!!["movement"]["actions"].map { it["key"].asText() } shouldContain "restore"
        propose(who, company, "bank", mapOf("refs" to listOf(transfer))).skipped() shouldContainExactly listOf("wrong_state")
        move("books/bank-movements/$transfer", who, seen(who, transfer).etag, "matched").status shouldBe 409
        delete("books/bank-movements/$transfer", who, seen(who, transfer).etag).status shouldBe 204
        delete("books/bank-movements/$fee", who, seen(who, fee).etag).code shouldBe "delete_not_allowed"
    }
}
