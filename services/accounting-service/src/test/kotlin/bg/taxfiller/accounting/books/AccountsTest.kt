package bg.taxfiller.accounting.books

import bg.taxfiller.accounting.someone
import io.kotest.matchers.collections.shouldContainAll
import io.kotest.matchers.shouldBe
import org.junit.jupiter.api.Test

/** The chart of accounts of a company: started from the list, broken down, closed, and stable once it is used. */
class AccountsTest : BooksTestBase() {
    @Test
    fun `a chart starts once from the list, every account waiting for a person's confirmation`() {
        val who = accountant(newFirm())
        val entity = entity()
        newProfile(who, entity)
        val added = post("books/accounts/start", who, mapOf("entityId" to entity)).body!!["added"].asInt()
        val accounts = accounts(who, entity)
        accounts.size shouldBe added
        accounts.keys shouldContainAll listOf("101", "123", "401", "411", "4531", "501", "503", "703")
        post("books/accounts/start", who, mapOf("entityId" to entity)).body!!["added"].asInt() shouldBe 0
        val customers = get("books/accounts/${accounts["411"]}", who)
        customers.body!!["data"]["verify"].asBoolean() shouldBe true
        customers.body["data"]["origin"].asText() shouldBe "list"
        val confirmed = patch("books/accounts/${customers.id}", who, customers.ifMatch(), mapOf("verify" to false))
        confirmed.body!!["data"]["verify"].asBoolean() shouldBe false
    }

    @Test
    fun `an own analytic account belongs to one of the same type, and a number exists once`() {
        val who = accountant(newFirm())
        val company = company(who)
        val body = mapOf("entityId" to company.entityId, "code" to "411/1", "name" to "Клиенти в страната", "type" to "asset")
        val own = create("books/accounts", who, body + mapOf("parentCode" to "411", "role" to "receivable"))
        own.status shouldBe 201
        own.body!!["data"]["origin"].asText() shouldBe "own"
        create("books/accounts", who, body).status shouldBe 409
        val second = body + ("code" to "411/2")
        create("books/accounts", who, second + ("parentCode" to "999")).errors() shouldBe mapOf("parentCode" to "not_found")
        create("books/accounts", who, second + ("parentCode" to "401")).errors() shouldBe mapOf("type" to "differs_from_parent")
        create("books/accounts", who, second + ("code" to "§")).errors() shouldBe mapOf("code" to "invalid")
        val found = get("books/accounts?entity=${company.entityId}&q=411", who).body!!["items"].map { it["data"]["code"].asText() }
        found shouldContainAll listOf("411", "411/1")
    }

    @Test
    fun `an account with lines keeps its meaning, and closes only when it is empty`() {
        val who = accountant(newFirm())
        val company = company(who)
        posted(who, entryBody(company, "501", "101"))
        val cash = get("books/accounts/${company.account("501")}", who)
        patch("books/accounts/${cash.id}", who, cash.ifMatch(), mapOf("type" to "expense", "role" to null)).status shouldBe 400
        patch("books/accounts/${cash.id}", who, cash.ifMatch(), mapOf("code" to "5011")).errors() shouldBe mapOf("code" to "in_use")
        delete("books/accounts/${cash.id}", who, cash.ifMatch()).code shouldBe "delete_not_allowed"
        move("books/accounts/${cash.id}", who, cash.ifMatch(), "closed").code shouldBe "account_has_balance"
        val renamed = patch("books/accounts/${cash.id}", who, cash.ifMatch(), mapOf("name" to "Каса в офиса"))
        renamed.status shouldBe 200
        posted(who, entryBody(company, "101", "501"))
        move("books/accounts/${cash.id}", who, renamed.ifMatch(), "closed").status shouldBe 200
        create("books/entries", who, entryBody(company, "501", "101")).errors() shouldBe mapOf("lines[0].accountId" to "closed")
    }

    @Test
    fun `an unused account can be deleted, and a stale change is refused`() {
        val who = accountant(newFirm())
        val company = company(who)
        val account = get("books/accounts/${company.account("152")}", who)
        patch("books/accounts/${account.id}", who, "\"7\"", mapOf("name" to "x")).status shouldBe 409
        patch("books/accounts/${account.id}", who, null, mapOf("name" to "x")).status shouldBe 428
        delete("books/accounts/${account.id}", who, account.ifMatch()).status shouldBe 204
        get("books/accounts/${account.id}", who).status shouldBe 404
    }

    @Test
    fun `the books need an active profile and the right to write`() {
        val firm = newFirm()
        val who = accountant(firm)
        post("books/accounts/start", who, mapOf("entityId" to someone())).errors() shouldBe mapOf("entityId" to "no_profile")
        val company = company(who)
        post("books/accounts/start", member(firm, "read-only"), mapOf("entityId" to company.entityId)).status shouldBe 403
        get("books/accounts?entity=${company.entityId}", member(firm, "read-only")).status shouldBe 200
    }
}
