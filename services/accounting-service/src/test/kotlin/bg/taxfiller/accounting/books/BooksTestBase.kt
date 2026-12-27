package bg.taxfiller.accounting.books

import bg.taxfiller.accounting.Answer
import bg.taxfiller.accounting.Member
import bg.taxfiller.accounting.payroll.PayrollTestBase
import com.fasterxml.jackson.databind.JsonNode
import io.kotest.matchers.shouldBe
import java.math.BigDecimal

/** A company whose books were started from the module's list: its entity and its accounts by number. */
data class Company(
    val entityId: String,
    val profileId: String,
    val accounts: Map<String, String>,
) {
    fun account(code: String): String = accounts.getValue(code)
}

/** An invoice of a made-up customer. */
data class Bill(
    val number: String,
    val amount: String = "120.00",
    val partner: String = "Примерен клиент ООД",
    val due: String = "2026-03-20",
)

/** Short helpers for the double-entry books. Companies and partners are made up. */
abstract class BooksTestBase : PayrollTestBase() {
    protected fun company(
        who: Member,
        entityId: String = entity(),
    ): Company {
        val profile = newProfile(who, entityId)
        post("books/accounts/start", who, mapOf("entityId" to entityId)).status shouldBe 200
        return Company(entityId, profile.id, accounts(who, entityId))
    }

    protected fun accounts(
        who: Member,
        entityId: String,
    ): Map<String, String> {
        val found = mutableMapOf<String, String>()
        var cursor = ""
        do {
            val page = get("books/accounts?entity=$entityId&limit=50$cursor", who).body!!
            page["items"].associateTo(found) { it["data"]["code"].asText() to it["id"].asText() }
            cursor = "&cursor=${page["nextCursor"].asText()}"
        } while (page["nextCursor"].isTextual)
        return found
    }

    protected fun debit(
        accountId: String,
        amount: String,
        fields: Map<String, Any?> = emptyMap(),
    ): Map<String, Any?> = mapOf("accountId" to accountId, "debit" to amount) + fields

    protected fun credit(
        accountId: String,
        amount: String,
        fields: Map<String, Any?> = emptyMap(),
    ): Map<String, Any?> = mapOf("accountId" to accountId, "credit" to amount) + fields

    /** A plain entry: [amount] from account [to] to account [from], both by number. */
    protected fun entryBody(
        company: Company,
        from: String,
        to: String,
        amount: String = "100.00",
        date: String = "2026-03-10",
    ): Map<String, Any?> =
        mapOf(
            "entityId" to company.entityId,
            "entryDate" to date,
            "description" to "Примерна операция",
            "lines" to listOf(debit(company.account(from), amount), credit(company.account(to), amount)),
        )

    protected fun draft(
        who: Member,
        body: Map<String, Any?>,
    ): Answer = create("books/entries", who, body).also { it.status shouldBe 201 }

    protected fun posted(
        who: Member,
        body: Map<String, Any?>,
    ): Answer = postEntry(who, draft(who, body).id)

    protected fun postEntry(
        who: Member,
        id: String,
    ): Answer = move("books/entries/$id", who, get("books/entries/$id", who).ifMatch(), "posted").also { it.status shouldBe 200 }

    /** An invoice in the books: the customer owes its amount. */
    protected fun invoice(
        who: Member,
        company: Company,
        bill: Bill,
    ): Answer {
        val lines =
            listOf(
                debit(company.account("411"), bill.amount, mapOf("partnerName" to bill.partner, "dueOn" to bill.due)),
                credit(company.account("703"), bill.amount),
            )
        val document = mapOf("type" to "01", "number" to bill.number, "date" to "2026-03-10")
        return posted(who, entryBody(company, "411", "703") + mapOf("lines" to lines, "document" to document))
    }

    protected fun propose(
        who: Member,
        company: Company,
        source: String,
        fields: Map<String, Any?>,
        key: String? = null,
    ): Answer {
        val body = mapOf("entityId" to company.entityId, "source" to source) + fields
        return if (key == null) create("books/proposals", who, body) else create("books/proposals", who, body, key)
    }

    /** The lines of an entry as "number debit credit", in their order. */
    protected fun lines(entry: JsonNode): List<String> =
        entry["data"]["lines"].map { "${it["accountCode"].asText()} ${it["debit"].asText()} ${it["credit"].asText()}" }

    protected fun month(
        who: Member,
        company: Company,
        period: String = "2026-03",
    ): Answer = create("books/months", who, mapOf("entityId" to company.entityId, "period" to period)).also { it.status shouldBe 201 }

    /** Moves a month or a year of the books at its current version. */
    protected fun books(
        path: String,
        who: Member,
        to: String,
        input: Map<String, Any?> = emptyMap(),
    ): Answer = move("books/$path", who, get("books/$path", who).ifMatch(), to, input)

    /** The month opened, checked by [who], approved and closed by [second]. */
    protected fun closedBooks(
        who: Member,
        second: Member,
        company: Company,
        period: String = "2026-03",
    ): Answer {
        val month = month(who, company, period)
        books("months/${month.id}", who, "checked").status shouldBe 200
        books("months/${month.id}", second, "approved").status shouldBe 200
        return books("months/${month.id}", second, "closed").also { it.status shouldBe 200 }
    }

    protected fun JsonNode.money(field: String): BigDecimal = BigDecimal(this[field].asText())

    protected fun Answer.errors(): Map<String, String> = body!!["errors"].associate { it["field"].asText() to it["code"].asText() }

    protected fun Answer.skipped(): List<String> = body!!["skipped"].map { it["reason"]["key"].asText() }
}
