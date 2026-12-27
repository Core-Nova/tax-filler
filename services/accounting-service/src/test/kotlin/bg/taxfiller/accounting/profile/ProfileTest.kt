package bg.taxfiller.accounting.profile

import bg.taxfiller.accounting.AccountingTestBase
import bg.taxfiller.accounting.REGISTERED
import bg.taxfiller.accounting.someone
import io.kotest.matchers.collections.shouldContainExactly
import io.kotest.matchers.shouldBe
import org.junit.jupiter.api.Test

/** Accounting profiles: one per entity, facts with their history by date, the shape checks and who may do what. */
class ProfileTest : AccountingTestBase() {
    @Test
    fun `a profile is made once per entity, a retry gets the same one`() {
        val who = accountant(newFirm())
        val client = someone()
        val body = REGISTERED + ("entityId" to entity(client))
        val key = someone()
        val first = create("accounting-profiles", who, body, key)
        first.status shouldBe 201
        first.body!!["data"]["clientId"].asText() shouldBe client
        create("accounting-profiles", who, body, key).id shouldBe first.id
        create("accounting-profiles", who, body).code shouldBe "duplicate"
        get("accounting-profiles?client=$client", who).body!!["items"].size() shouldBe 1
    }

    @Test
    fun `an entity practice-service does not show is refused by name`() {
        val answer = create("accounting-profiles", accountant(newFirm()), mapOf("entityId" to someone()))
        answer.status shouldBe 400
        answer.body!!["errors"][0]["field"].asText() shouldBe "entityId"
        answer.body["errors"][0]["code"].asText() shouldBe "not_found"
    }

    @Test
    fun `the profile answers for one day with what held then`() {
        val who = accountant(newFirm())
        val facts =
            mapOf(
                "vatRegistrations" to
                    listOf(
                        mapOf("vatNumber" to "BG000000000", "ground" to "art97a", "from" to "2021-01-01", "to" to "2023-12-31"),
                        mapOf("vatNumber" to "BG000000000", "ground" to "art96", "from" to "2024-01-01"),
                    ),
                "creditCoefficients" to
                    listOf(
                        mapOf("year" to 2024, "value" to "0.50"),
                        mapOf("year" to 2024, "value" to "0.55", "final" to true),
                    ),
                "payroll" to listOf(mapOf("hasEmployees" to true, "activityCode" to "62.01", "from" to "2024-06-01")),
            )
        val profile = newProfile(who, facts = facts)
        val before = get("accounting-profiles/${profile.id}/on?date=2023-12-31", who).body!!
        before["vatRegistration"]["ground"].asText() shouldBe "art97a"
        before["payroll"].isNull shouldBe true
        val after = get("accounting-profiles/${profile.id}/on?date=2024-06-01", who).body!!
        after["vatRegistration"]["ground"].asText() shouldBe "art96"
        after["creditCoefficient"].asText() shouldBe "0.55"
        after["creditCoefficient"].isTextual shouldBe true
        after["payroll"]["hasEmployees"].asBoolean() shouldBe true
        get("accounting-profiles/${profile.id}/on?date=nope", who).status shouldBe 400
    }

    @Test
    fun `every wrong fact is named at once`() {
        val who = accountant(newFirm())
        val body =
            mapOf(
                "entityId" to entity(),
                "vatRegistrations" to
                    listOf(
                        mapOf("vatNumber" to "BG000000000", "ground" to "art96", "from" to "2024-01-01"),
                        mapOf("vatNumber" to "x", "ground" to "art 96", "from" to "2025-01-01", "to" to "2024-01-01"),
                    ),
                "creditCoefficients" to listOf(mapOf("year" to 2024, "value" to "1.01")),
                "companyYears" to listOf(mapOf("year" to 2024, "netSales" to "1.001"), mapOf("year" to 2024)),
            )
        val errors = create("accounting-profiles", who, body).body!!["errors"].map { "${it["field"].asText()} ${it["code"].asText()}" }
        errors shouldContainExactly
            listOf(
                "vatRegistrations[1].vatNumber invalid",
                "vatRegistrations[1].ground invalid",
                "creditCoefficients[0].value invalid",
                "companyYears[0].netSales invalid",
                "vatRegistrations[1].to before_from",
                "vatRegistrations overlaps",
                "companyYears duplicate_year",
            )
    }

    @Test
    fun `an edit needs the version read, names the changed fields in the history and refuses unknown ones`() {
        val who = accountant(newFirm())
        val profile = newProfile(who)
        val path = "accounting-profiles/${profile.id}"
        patch(path, who, null, mapOf("firstInactiveYear" to 2025)).status shouldBe 428
        val edited = patch(path, who, profile.ifMatch(), mapOf("firstInactiveYear" to 2025))
        edited.status shouldBe 200
        edited.version shouldBe 2
        patch(path, who, profile.ifMatch(), mapOf("firstInactiveYear" to 2024)).code shouldBe "record_changed"
        patch(path, who, edited.ifMatch(), mapOf("clientId" to someone())).body!!["errors"][0]["code"].asText() shouldBe "unknown_field"
        patch(
            path,
            who,
            edited.ifMatch(),
            mapOf("branches" to listOf(mapOf("number" to "a"))),
        ).body!!["errors"][0]["field"].asText() shouldBe
            "branches[0].number"
        patch(path, who, edited.ifMatch(), mapOf("firstInactiveYear" to 2025)).version shouldBe 2
        val line = get("$path/history", who).body!!["items"][0]
        line["changes"].map { it.asText() } shouldContainExactly listOf("firstInactiveYear")
        line["actorId"].asText() shouldBe who.sub
    }

    @Test
    fun `an archived profile is not edited until it is restored`() {
        val who = accountant(newFirm())
        val profile = newProfile(who)
        val path = "accounting-profiles/${profile.id}"
        val archived = move(path, who, profile.ifMatch(), "archived")
        archived.body!!["actions"].map { it["key"].asText() } shouldContainExactly listOf("restore")
        patch(path, who, archived.ifMatch(), mapOf("firstInactiveYear" to 2025)).status shouldBe 400
        move(path, who, archived.ifMatch(), "active").status shouldBe 200
    }

    @Test
    fun `roles - reception sees nothing, read-only reads, an assistant writes, only a partner changes the settings`() {
        val firm = newFirm()
        val profile = newProfile(assistant(firm))
        get("accounting-profiles/${profile.id}", member(firm, "reception")).status shouldBe 403
        val reader = member(firm, "read-only")
        get("accounting-profiles/${profile.id}", reader).body!!["actions"].size() shouldBe 0
        patch("accounting-profiles/${profile.id}", reader, profile.ifMatch(), mapOf("firstInactiveYear" to 2025)).status shouldBe 403
        val change = mapOf("version" to 0, "requireApproval" to false)
        put("accounting-settings", accountant(firm), change).status shouldBe 403
        val partner = partner(firm)
        get("accounting-settings", reader).body!!["requireApproval"].asBoolean() shouldBe true
        put("accounting-settings", partner, change).body!!["version"].asInt() shouldBe 1
        put("accounting-settings", partner, change).code shouldBe "record_changed"
    }
}
