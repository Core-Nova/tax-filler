package bg.taxfiller.accounting.corporate

import bg.taxfiller.accounting.Member
import com.fasterxml.jackson.databind.JsonNode
import io.kotest.matchers.collections.shouldBeEmpty
import io.kotest.matchers.collections.shouldContainExactly
import io.kotest.matchers.shouldBe
import org.junit.jupiter.api.Test

/** The registers a closed year leaves to the next: losses, open differences and the tax plan. */
class CorporateCarryTest : CorporateTestBase() {
    private data class Company(
        val who: Member,
        val second: Member,
        val entity: String,
    )

    private fun company(): Company {
        val firm = newFirm()
        val who = accountant(firm)
        return Company(who, partner(firm), entity().also { newProfile(who, it) })
    }

    /** 2026 with a loss of its own, losses of before, an open difference and an asset; closed. */
    private fun closedYear(company: Company): String {
        val year = newYear(company.who, company.entity).id
        val patch =
            statements(income = "100.00", expenses = "400.00") +
                mapOf(
                    "losses" to
                        listOf(
                            mapOf("year" to 2024, "amount" to "500.00", "used" to "100.00"),
                            mapOf("year" to 2021, "amount" to "70.00"),
                            mapOf("year" to 2020, "amount" to "80.00"),
                            mapOf("year" to 2025, "amount" to "90.00", "foreign" to true),
                        ),
                    "openDifferences" to listOf(mapOf("code" to "UNPAID_INCOME", "amount" to "200.00")),
                    "assets" to listOf(asset("Машина", mapOf("months" to 6, "accounting" to "30.00"))),
                )
        enter(year, company.who, patch).status shouldBe 200
        closed(year, company.who, company.second)
        return year
    }

    private fun data(
        id: String,
        who: Member,
    ): JsonNode = get("corporate/years/$id", who).body!!["data"]

    private fun losses(data: JsonNode) = data["losses"].map { "${it["year"].asInt()} ${it["amount"].asText()} ${it["used"].asText()}" }

    @Test
    fun `a new year opens with what the closed year before left`() {
        val company = company()
        closedYear(company)
        val next = data(newYear(company.who, company.entity, 2027).id, company.who)
        // 2021 ends with 2026, 2020 ended before; the foreign loss stays a person's question
        losses(next) shouldContainExactly listOf("2024 500.00 100.00", "2025 90.00 0.00", "2026 300.00 0.00")
        next["openDifferences"][0]["amount"].asText() shouldBe "200.00"
        val asset = next["assets"].single()
        asset["accumulated"].asText() shouldBe "100.00"
        asset["accounting"].asText() shouldBe "0.00"
        asset["months"].asInt() shouldBe 12
        next["statements"].isNull shouldBe true
    }

    @Test
    fun `closing hands the registers to an open next year and keeps the assets entered there`() {
        val company = company()
        val next = newYear(company.who, company.entity, 2027).id
        enter(next, company.who, mapOf("assets" to listOf(asset("Нова машина"))))
        val year = newYear(company.who, company.entity).id
        missing(next, company.who) shouldContainExactly listOf("statements", "previous_year_open")
        enter(year, company.who, statements(income = "0.00") + mapOf("assets" to listOf(asset("Машина"))))
        closed(year, company.who, company.second)
        val after = data(next, company.who)
        losses(after) shouldContainExactly listOf("2026 400.00 0.00")
        after["assets"].map { it["ref"].asText() } shouldContainExactly listOf("Машина", "Нова машина")
        missing(next, company.who) shouldContainExactly listOf("statements")
    }

    @Test
    fun `a year closed again updates the next one only while nobody changed what it was given`() {
        val company = company()
        val year = closedYear(company)
        val next = newYear(company.who, company.entity, 2027).id
        year(year, company.second, "open", mapOf("reason" to "Нов документ")).status shouldBe 200
        enter(year, company.who, statements(income = "100.00", expenses = "500.00"))
        closed(year, company.who, company.second)
        losses(data(next, company.who)).last() shouldBe "2026 400.00 0.00"
        // now a person corrects a figure in 2027: another close leaves it alone and the screen says that they differ
        enter(next, company.who, mapOf("losses" to listOf(mapOf("year" to 2026, "amount" to "350.00")))).status shouldBe 200
        missing(next, company.who) shouldContainExactly listOf("statements", "opening_differs")
        year(year, company.second, "open", mapOf("reason" to "Още един")).status shouldBe 200
        closed(year, company.who, company.second)
        losses(data(next, company.who)) shouldContainExactly listOf("2026 350.00 0.00")
        val carried =
            post("corporate/years/$next/carry", company.who, emptyMap<String, Any>(), get("corporate/years/$next", company.who).ifMatch())
        carried.status shouldBe 200
        losses(carried.body!!["data"]).last() shouldBe "2026 400.00 0.00"
        missing(next, company.who) shouldContainExactly listOf("statements")
    }

    @Test
    fun `an asset that was sold is not brought back by a look, and there is nothing to carry from an open year`() {
        val company = company()
        closedYear(company)
        val next = newYear(company.who, company.entity, 2027)
        enter(next.id, company.who, mapOf("assets" to emptyList<Any>()))
        (missing(next.id, company.who) - "statements").shouldBeEmpty()
        val third = newYear(company.who, company.entity, 2028)
        post("corporate/years/${third.id}/carry", company.who, emptyMap<String, Any>(), third.ifMatch()).code shouldBe "previous_year_open"
    }
}
