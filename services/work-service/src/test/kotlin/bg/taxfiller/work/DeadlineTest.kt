package bg.taxfiller.work

import bg.taxfiller.work.model.RuleCondition
import bg.taxfiller.work.model.RuleDeadline
import io.kotest.matchers.collections.shouldContainExactly
import io.kotest.matchers.shouldBe
import org.junit.jupiter.api.Test
import org.springframework.beans.factory.annotation.Autowired
import java.time.LocalDate

/** Deadlines: the record pattern, moves, access, and generation from the (fake) rule pack's deadlines section. */
class DeadlineTest : WorkTestBase() {
    @Autowired lateinit var rulePacks: FakeDeadlineSource

    private fun deadlineBody(
        entityId: String = someone(),
        extra: Map<String, Any?> = emptyMap(),
    ): Map<String, Any?> =
        mapOf("entityId" to entityId, "ruleKey" to "example-return", "year" to 2026, "period" to "2026-11", "due" to "2026-12-14") + extra

    @Test
    fun `a deadline is made once per entity, rule and period, met, reopened and missed`() {
        val firm = newFirm()
        val accountant = accountant(firm)
        val job = newJob(accountant)
        val entity = someone()
        val key = someone()
        val body = deadlineBody(entity, mapOf("jobId" to job.id, "generated" to true))
        var deadline = create("deadlines", accountant, body, key)
        deadline.status shouldBe 201
        deadline.body!!["data"].has("generated") shouldBe false
        deadline.body!!["data"]["clientId"].asText() shouldBe job.body!!["data"]["clientId"].asText()
        deadline.body!!["actions"].map { it["key"].asText() } shouldContainExactly listOf("met", "miss", "edit", "delete")
        create("deadlines", accountant, body, key).id shouldBe deadline.id
        create("deadlines", accountant, deadlineBody(entity)).code shouldBe "duplicate"
        create("deadlines", accountant, deadlineBody(entity, mapOf("period" to "2026-12"))).status shouldBe 201
        create("deadlines", accountant, deadlineBody(entity) - "due").body!!["errors"][0]["field"].asText() shouldBe "due"

        deadline =
            patch("deadlines/${deadline.id}", accountant, deadline.ifMatch(), mapOf("due" to "2026-12-15")).also { it.status shouldBe 200 }
        patch("deadlines/${deadline.id}", accountant, "\"1\"", mapOf("due" to "2026-12-16")).code shouldBe "record_changed"
        patch("deadlines/${deadline.id}", accountant, deadline.ifMatch(), mapOf("entityId" to someone()))
            .body!!["errors"][0]["code"]
            .asText() shouldBe "immutable"
        deadline = move("deadlines/${deadline.id}", accountant, deadline.ifMatch(), "met").also { it.status shouldBe 200 }
        move("deadlines/${deadline.id}", accountant, deadline.ifMatch(), "missed").code shouldBe "transition_not_allowed"
        deadline = move("deadlines/${deadline.id}", accountant, deadline.ifMatch(), "upcoming")
        deadline = move("deadlines/${deadline.id}", accountant, deadline.ifMatch(), "missed").also { it.status shouldBe 200 }
        historyMoves("deadlines/${deadline.id}", accountant) shouldContainExactly listOf("missed", "upcoming", "met", "-", "-")
        get("deadlines?from=2026-12-15&to=2026-12-15&status=missed", accountant).body!!["items"].size() shouldBe 1
        get("deadlines?entity=$entity&sort=due", accountant).body!!["items"].size() shouldBe 2
        delete("deadlines/${deadline.id}", accountant, deadline.ifMatch()).status shouldBe 204
    }

    @Test
    fun `another firm's and a restricted client's deadlines are 404, and reception may not write`() {
        val firm = newFirm()
        val partner = partner(firm)
        val client = someone()
        val deadline = create("deadlines", partner, deadlineBody(extra = mapOf("clientId" to client)))
        get("deadlines/${deadline.id}", partner(newFirm())).status shouldBe 404
        move("deadlines/${deadline.id}", partner(newFirm()), deadline.ifMatch(), "met").status shouldBe 404
        val reception = member(firm, "reception")
        get("deadlines/${deadline.id}", reception).status shouldBe 200
        create("deadlines", reception, deadlineBody()).status shouldBe 403
        move("deadlines/${deadline.id}", reception, deadline.ifMatch(), "met").status shouldBe 403
        val assigned = accountant(firm)
        restrict(firm, client, assigned.sub)
        get("deadlines/${deadline.id}", accountant(firm)).status shouldBe 404
        get("deadlines/${deadline.id}", assigned).status shouldBe 200
    }

    @Test
    fun `generation makes the rule pack's deadlines for the firm's jobs once, with firm manage`() {
        val firm = newFirm()
        val partner = partner(firm)
        val entity = someone()
        newJob(partner, extra = mapOf("entityId" to entity, "serviceKey" to "vat_monthly"))
        newJob(partner, extra = mapOf("serviceKey" to "payroll"))
        rulePacks.byYear[2031] =
            listOf(
                RuleDeadline(
                    "example-vat",
                    setOf("vat_monthly"),
                    "2031-01",
                    LocalDate.parse("2031-02-17"),
                    statutoryDue = LocalDate.parse("2031-02-15"),
                    title = "Справка-декларация по ЗДДС",
                ),
                RuleDeadline("example-annual", setOf("annual_accounts"), null, LocalDate.parse("2031-06-30")),
            )
        post("deadlines/generate?year=2031", accountant(firm), emptyMap<String, Any>()).status shouldBe 403
        val first = post("deadlines/generate?year=2031", partner, emptyMap<String, Any>())
        first.status shouldBe 200
        first.body!!["created"].asInt() shouldBe 1
        first.body!!["existing"].asInt() shouldBe 0
        rulePacks.tokens.last() shouldBe partner.token
        val again = post("deadlines/generate?year=2031", partner, emptyMap<String, Any>())
        again.body!!["created"].asInt() shouldBe 0
        again.body!!["existing"].asInt() shouldBe 1
        val made = get("deadlines?entity=$entity", partner).body!!["items"]
        made.size() shouldBe 1
        made[0]["data"]["generated"].asBoolean() shouldBe true
        // 15 February 2031 is a Saturday: the last day is the Monday, and the date of the act stays visible
        made[0]["data"]["due"].asText() shouldBe "2031-02-17"
        made[0]["data"]["statutoryDue"].asText() shouldBe "2031-02-15"
        made[0]["data"]["title"].asText() shouldBe "Справка-декларация по ЗДДС · 2031-01"
        get("deadlines/${made[0]["id"].asText()}/history", partner).body!!["items"][0]["actorId"].asText() shouldBe partner.sub
        post("deadlines/generate?year=2032", partner, emptyMap<String, Any>()).body!!["created"].asInt() shouldBe 0
        post("deadlines/generate?year=1999", partner, emptyMap<String, Any>()).status shouldBe 400
    }

    @Test
    fun `a deadline the pack ties to an unknown fact is answered, not created, until somebody creates it (TX02)`() {
        val firm = newFirm()
        val partner = partner(firm)
        val entity = someone()
        newJob(partner, extra = mapOf("entityId" to entity, "serviceKey" to "vat_monthly"))
        val condition = RuleCondition("eu_business_supplies", "eq", "true")
        rulePacks.byYear[2033] =
            listOf(
                RuleDeadline("example-vat", setOf("vat_monthly"), "2033-01", LocalDate.parse("2033-02-14")),
                RuleDeadline("vies", setOf("vat_monthly"), "2033-01", LocalDate.parse("2033-02-14"), conditions = listOf(condition)),
                RuleDeadline("vies", setOf("vat_monthly"), "2033-02", LocalDate.parse("2033-03-14"), conditions = listOf(condition)),
            )
        val body = post("deadlines/generate?year=2033", partner, emptyMap<String, Any>()).body!!
        body["created"].asInt() shouldBe 1
        val open = body["conditional"].single()
        open["entityId"].asText() shouldBe entity
        open["ruleKey"].asText() shouldBe "vies"
        open["conditions"][0]["fact"].asText() shouldBe "eu_business_supplies"
        open["periods"].map { it["due"].asText() } shouldBe listOf("2033-02-14", "2033-03-14")
        get("deadlines?entity=$entity", partner).body!!["items"].size() shouldBe 1
        val january =
            mapOf("entityId" to entity, "clientId" to open["clientId"].asText(), "ruleKey" to "vies", "year" to 2033) +
                mapOf("period" to "2033-01", "title" to "vies 2033-01", "due" to "2033-02-14")
        create("deadlines", partner, january).status shouldBe 201
        val again = post("deadlines/generate?year=2033", partner, emptyMap<String, Any>()).body!!
        again["conditional"].single()["periods"].map { it["period"].asText() } shouldBe listOf("2033-02")
    }

    @Test
    fun `an open deadline said not to apply is remembered for the entity and the year, and can be taken back (TX31)`() {
        val firm = newFirm()
        val partner = partner(firm)
        val entities = List(2) { someone() }
        entities.forEach { newJob(partner, extra = mapOf("entityId" to it, "serviceKey" to "vat_monthly")) }
        val condition = listOf(RuleCondition("eu_business_supplies", "eq", "true"))
        listOf(2034, 2035).forEach { year ->
            val due = LocalDate.parse("$year-02-14")
            rulePacks.byYear[year] = listOf(RuleDeadline("vies", setOf("vat_monthly"), "$year-01", due, conditions = condition))
        }
        val decision = mapOf("entityId" to entities[0], "ruleKey" to "vies", "year" to 2034, "notApplicable" to true)
        without(partner, 2034) shouldBe emptyList()
        put("deadlines/decisions", accountant(firm), null, decision).status shouldBe 403
        put("deadlines/decisions", partner(newFirm()), null, decision).status shouldBe 404
        put("deadlines/decisions", partner, null, decision + ("entityId" to someone())).status shouldBe 404
        put("deadlines/decisions", partner, null, decision - "year").status shouldBe 400
        repeat(2) { put("deadlines/decisions", partner, null, decision).status shouldBe 204 }
        without(partner, 2034) shouldBe listOf(entities[0])
        without(partner, 2035) shouldBe emptyList()
        get("deadlines?entity=${entities[0]}", partner).body!!["items"].size() shouldBe 0
        put("deadlines/decisions", partner, null, decision + ("notApplicable" to false)).status shouldBe 204
        without(partner, 2034) shouldBe emptyList()
    }

    /** The entities a generation of [year] marks as having no such deadline. */
    private fun without(
        partner: Member,
        year: Int,
    ): List<String> =
        post("deadlines/generate?year=$year", partner, emptyMap<String, Any>())
            .body!!["conditional"]
            .filter { it["notApplicable"].asBoolean() }
            .map { it["entityId"].asText() }
}
