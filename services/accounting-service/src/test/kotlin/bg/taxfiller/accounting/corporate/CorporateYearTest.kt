package bg.taxfiller.accounting.corporate

import bg.taxfiller.accounting.model.EngineRefusedException
import bg.taxfiller.accounting.model.EngineUnavailableException
import bg.taxfiller.accounting.service.month.sha256
import io.kotest.matchers.collections.shouldContainExactly
import io.kotest.matchers.shouldBe
import org.junit.jupiter.api.Test
import java.math.BigDecimal

/** A company's tax year from the first figure to the filing: what is asked of tax-engine, who may do what, what is kept. */
class CorporateYearTest : CorporateTestBase() {
    @Test
    fun `a year needs a profile, exists once per tax year and says that the statements are missing`() {
        val who = accountant(newFirm())
        val entity = entity()
        val body = mapOf("entityId" to entity, "taxYear" to 2026)
        create("corporate/years", who, body).body!!["errors"][0]["code"].asText() shouldBe "no_profile"
        newProfile(who, entity)
        val year = create("corporate/years", who, body)
        year.status shouldBe 201
        year.body!!["links"]["self"].asText() shouldBe "/v1/corporate/years/${year.id}"
        create("corporate/years", who, body).code shouldBe "duplicate"
        create("corporate/years", who, body + ("taxYear" to 26)).body!!["errors"][0]["field"].asText() shouldBe "taxYear"
        missing(year.id, who) shouldContainExactly listOf("statements")
        val refused = compute(year.id, who)
        refused.status shouldBe 422
        refused.code shouldBe "period_incomplete"
        get("corporate/years?entity=$entity", who).body!!["counts"]["open"].asInt() shouldBe 1
    }

    @Test
    fun `what is entered is computed, stored and out of date after the next change`() {
        val who = accountant(newFirm())
        val year = companyYear(who)
        val assets = listOf(asset("Машина", mapOf("accounting" to "70.00", "acquiredOn" to "2025-02-01", "percent" to "20")))
        val entered = enter(year.id, who, statements() + mapOf("assets" to assets, "otherDepreciation" to "5"))
        entered.status shouldBe 200
        entered.body!!["data"]["otherDepreciation"].asText() shouldBe "5.00"
        val computed = compute(year.id, who)
        computed.body!!["data"]["computed"]["totalDue"].asText() shouldBe "60.00"
        computed.body["data"]["computed"]["stale"].asBoolean() shouldBe false
        corporateEngine.asked.single().accountingDepreciation() shouldBe BigDecimal("75.00")
        val shown = view(year.id, who)
        shown["result"]["result"]["workingPaper"][0]["amount"].asText() shouldBe "600.00"
        shown["result"]["fileAvailable"].asBoolean() shouldBe false
        shown["snapshotRevision"].isNull shouldBe true
        enter(year.id, who, statements(income = "2000.00")).body!!["data"]["computed"]["stale"].asBoolean() shouldBe true
        // the same figures again change nothing
        val version = get("corporate/years/${year.id}", who).version
        enter(year.id, who, statements(income = "2000")).version shouldBe version
        historyMoves("corporate/years/${year.id}", who).size shouldBe 4
    }

    @Test
    fun `figures that do not fit are refused by their fields, never by their values`() {
        val who = accountant(newFirm())
        val year = companyYear(who)
        val patch =
            mapOf(
                "statements" to mapOf("income" to "-1.00", "expenses" to "0.001"),
                "adjustments" to listOf(mapOf("code" to "НЕ", "direction" to "UP", "amount" to "1.00")),
                "assets" to listOf(asset("a"), asset("a", mapOf("months" to 13))),
                "losses" to listOf(mapOf("year" to 2025, "amount" to "1.00"), mapOf("year" to 2025, "amount" to "2.00")),
                "relief" to "1.00",
            )
        val refused = enter(year.id, who, patch)
        refused.status shouldBe 400
        refused.body!!["errors"].map { "${it["field"].asText()} ${it["code"].asText()}" }.toSet() shouldBe
            setOf(
                "statements.income negative",
                "statements.expenses invalid",
                "adjustments[0].code invalid",
                "adjustments[0].direction invalid",
                "assets[1].months invalid",
                "assets duplicate",
                "losses duplicate",
            )
        enter(year.id, who, mapOf("taxYear" to 2025)).body!!["errors"][0]["code"].asText() shouldBe "unknown_field"
        patch("corporate/years/${year.id}", who, null, statements()).status shouldBe 428
    }

    @Test
    fun `a second person approves, the close keeps exactly what was approved, and a reopening needs a reason`() {
        val firm = newFirm()
        val (who, second) = accountant(firm) to partner(firm)
        joined(who)
        joined(second)
        val year = companyYear(who)
        enter(year.id, who, statements())
        year(year.id, who, "checked").status shouldBe 200
        enter(year.id, who, statements(income = "1.00")).code shouldBe "record_locked"
        year(year.id, who, "approved").code shouldBe "reviewer_must_differ"
        year(year.id, second, "approved").status shouldBe 200
        val closed = year(year.id, second, "closed")
        closed.body!!["lock"]["reason"].asText() shouldBe "corporate_year_closed"
        corporateEngine.asked.size shouldBe 1
        val snapshot = get("corporate/years/${year.id}/snapshots", who).body!!["items"].single()
        snapshot["totalDue"].asText() shouldBe "60.00"
        snapshot["packVersion"].asText() shouldBe "2026.0.0"
        val kept = inFirm(firm) { jdbc.sql("select content from corporate_snapshot").query(String::class.java).single() }
        snapshot["checksum"].asText() shouldBe sha256(kept.toByteArray())
        val detail = get("corporate/years/${year.id}/snapshots/1", who).body!!
        detail["inputs"]["statements"]["income"].asText() shouldBe "1000.00"
        detail["result"]["result"]["summary"]["tax"].asText() shouldBe "60.00"
        get("corporate/years/${year.id}/snapshots/2", who).status shouldBe 404
        val filing = mapOf("incomingNumber" to "26000000000", "filedOn" to "2026-07-20")
        year(year.id, second, "filed", filing).body!!["data"]["filed"]["incomingNumber"].asText() shouldBe "26000000000"
        year(year.id, second, "open").body!!["errors"][0]["field"].asText() shouldBe "input.reason"
        val reopened = year(year.id, second, "open", mapOf("reason" to "Нов документ"))
        reopened.body!!["data"]["filedBefore"].asBoolean() shouldBe true
        delete("corporate/years/${year.id}", who, reopened.ifMatch()).code shouldBe "delete_not_allowed"
    }

    @Test
    fun `a year that cannot be filed is stored when computed and refused when checked`() {
        val who = accountant(newFirm())
        val year = companyYear(who)
        enter(year.id, who, statements(income = "666.00"))
        compute(year.id, who).body!!["data"]["computed"]["blocked"].asBoolean() shouldBe true
        view(year.id, who)["result"]["result"]["findings"][0]["severity"].asText() shouldBe "blocks_filing"
        val refused = year(year.id, who, "checked")
        refused.status shouldBe 422
        refused.code shouldBe "return_blocked"
        refused.body!!["findings"].map { it.asText() } shouldContainExactly listOf("corporate.example")
    }

    @Test
    fun `a year tax-engine has no rules for or no answer to stays as it was`() {
        val who = accountant(newFirm())
        val year = companyYear(who, 2025)
        enter(year.id, who, statements())
        corporateEngine.failure = EngineRefusedException("corporate_not_defined")
        compute(year.id, who).code shouldBe "corporate_not_defined"
        corporateEngine.failure = EngineUnavailableException()
        year(year.id, who, "checked").status shouldBe 503
        get("corporate/years/${year.id}", who).body!!["data"]["computed"].isNull shouldBe true
    }

    @Test
    fun `an open year is deleted with its result, and only who may write changes one`() {
        val firm = newFirm()
        val who = accountant(firm)
        val year = companyYear(who)
        enter(year.id, who, statements())
        compute(year.id, who)
        val reader = member(firm, "read-only")
        val state = get("corporate/years/${year.id}", reader)
        state.status shouldBe 200
        state.body!!["actions"].size() shouldBe 0
        enter(year.id, reader, statements()).status shouldBe 403
        delete("corporate/years/${year.id}", who, state.ifMatch()).status shouldBe 204
        count("corporate_year", firm) shouldBe 0
        count("corporate_result", firm) shouldBe 0
    }
}
