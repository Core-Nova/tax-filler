package bg.taxfiller.accounting.corporate

import bg.taxfiller.accounting.someone
import io.kotest.matchers.shouldBe
import org.junit.jupiter.api.Test

/** Company tax belongs to one firm, follows the client's restriction and goes with the other books. */
class CorporateIsolationTest : CorporateTestBase() {
    @Test
    fun `another firm sees no row and no record`() {
        val firm = newFirm()
        val who = accountant(firm)
        val year = companyYear(who).id
        enter(year, who, statements())
        closed(year, who, partner(firm))
        listOf("corporate_year", "corporate_result", "corporate_snapshot").forEach { table ->
            count(table, firm) shouldBe 1
            count(table, newFirm()) shouldBe 0
            count(table, null) shouldBe 0
        }
        val stranger = partner(newFirm())
        listOf("", "/view", "/history", "/snapshots", "/snapshots/1").forEach {
            get("corporate/years/$year$it", stranger).status shouldBe
                404
        }
    }

    @Test
    fun `a restricted client's year is hidden from people not assigned to it, in lists too`() {
        val firm = newFirm()
        val assigned = accountant(firm)
        val client = someone()
        val entity = entity(client).also { newProfile(assigned, it) }
        val year = newYear(assigned, entity).id
        restrict(firm, client, assigned.sub)
        val other = accountant(firm)
        get("corporate/years/$year", other).status shouldBe 404
        get("corporate/years", other).body!!["items"].size() shouldBe 0
        get("corporate/years", assigned).body!!["items"].size() shouldBe 1
        create("corporate/years", other, mapOf("entityId" to entity, "taxYear" to 2025)).status shouldBe 404
    }

    @Test
    fun `an erasure counts the last tax year and removes the years with the books`() {
        val firm = newFirm()
        val partner = partner(firm)
        val client = someone()
        val entity = entity(client)
        val profile = newProfile(partner, entity)
        newYear(partner, entity, 2013)
        clientStatus(firm, client, "former", "2012-01-10T10:00:00Z")
        val path = "accounting-profiles/${profile.id}/erasure"
        val dry = post(path, partner, emptyMap<String, Any>()).body!!
        dry["corporateYears"].asInt() shouldBe 1
        dry["keepUntil"].asText() shouldBe "2023-12-31"
        post(path, partner, mapOf("dryRun" to false)).status shouldBe 200
        count("corporate_year", firm) shouldBe 0
        // the line that says who erased the books
        count("record_activity", firm) shouldBe 1
    }
}
