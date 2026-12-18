package bg.taxfiller.work

import bg.taxfiller.work.model.RuleDeadline
import io.kotest.matchers.collections.shouldContainExactly
import io.kotest.matchers.shouldBe
import io.kotest.matchers.string.shouldStartWith
import org.junit.jupiter.api.Test
import org.springframework.beans.factory.annotation.Autowired
import java.time.LocalDate

/**
 * Recurring work (AF08): job templates on the record pattern, and generation of the jobs ahead for every engagement of
 * the template's service, with due dates from the (fake) rule pack's compliance calendar or the firm's own days, once.
 * Years 2035-2037 are this test's own in the shared [FakeDeadlineSource].
 */
class RecurringWorkTest : WorkTestBase() {
    @Autowired lateinit var rulePacks: FakeDeadlineSource

    private fun vatTemplate(extra: Map<String, Any?> = emptyMap()): Map<String, Any?> =
        mapOf(
            "name" to "VAT monthly",
            "serviceKey" to "vat_monthly",
            "recurrence" to "monthly",
            "dueRule" to "example_vat",
            "leadDays" to 45,
            "checklist" to listOf("Collect the invoices", "Reconcile the bank"),
            "tasks" to listOf(mapOf("title" to "Prepare the return", "dueOffsetDays" to -3, "priority" to "urgent")),
        ) + extra

    private fun engagementJob(
        who: Member,
        serviceKey: String,
        period: String,
        engagement: String = someone(),
        clientId: String = someone(),
    ): Answer = newJob(who, clientId, mapOf("serviceKey" to serviceKey, "period" to period, "engagementId" to engagement))

    private fun generate(
        who: Member,
        asOf: String,
    ): Answer = post("job-templates/generate?asOf=$asOf", who, emptyMap<String, Any>())

    private fun firstError(answer: Answer) = answer.body!!["errors"][0].let { it["field"].asText() to it["code"].asText() }

    @Test
    fun `templates are checked, read by members, written and moved with firm manage`() {
        val firm = newFirm()
        val partner = partner(firm)
        val accountant = accountant(firm)
        create("job-templates", accountant, vatTemplate()).status shouldBe 403
        val made = create("job-templates", partner, vatTemplate() - "leadDays")
        made.status shouldBe 201
        made.body!!["data"]["leadDays"].asInt() shouldBe 45
        made.body!!["status"]["key"].asText() shouldBe "active"
        get("job-templates/${made.id}", accountant).status shouldBe 200
        get("job-templates?status=active", accountant).body!!["items"].size() shouldBe 1
        get("job-templates/${made.id}", partner(newFirm())).status shouldBe 404

        firstError(create("job-templates", partner, vatTemplate() - "dueRule")) shouldBe ("dueRule" to "required")
        firstError(create("job-templates", partner, vatTemplate(mapOf("dueDaysAfterPeriod" to 10)))) shouldBe ("dueRule" to "conflict")
        firstError(create("job-templates", partner, vatTemplate(mapOf("checklist" to listOf("A", "A"))))) shouldBe
            ("checklist[1]" to "duplicate")
        create("job-templates", partner, vatTemplate(mapOf("recurrence" to "weekly"))).status shouldBe 400

        val edited = patch("job-templates/${made.id}", partner, made.ifMatch(), mapOf("leadDays" to 30))
        edited.status shouldBe 200
        patch("job-templates/${made.id}", accountant, edited.ifMatch(), mapOf("leadDays" to 20)).status shouldBe 403
        val paused = move("job-templates/${made.id}", partner, edited.ifMatch(), "paused")
        paused.body!!["status"]["key"].asText() shouldBe "paused"
        move("job-templates/${made.id}", partner, paused.ifMatch(), "active").status shouldBe 200
        historyMoves("job-templates/${made.id}", accountant) shouldContainExactly listOf("active", "paused", "-", "-")
    }

    @Test
    fun `generation makes the periods due within the lead days for every engagement, once, from the rule pack`() {
        val firm = newFirm()
        val partner = partner(firm)
        rulePacks.byYear[2035] =
            listOf(
                RuleDeadline("example_vat", setOf("vat_monthly"), "2035-01", LocalDate.parse("2035-02-14")),
                RuleDeadline("example_vat", setOf("vat_monthly"), "2035-02", LocalDate.parse("2035-03-14")),
                RuleDeadline("example_vat", setOf("vat_monthly"), "2035-03", LocalDate.parse("2035-04-14")),
                RuleDeadline("example_annual", setOf("annual_accounts"), "2035", LocalDate.parse("2036-06-30")),
            )
        val first = someone()
        val known = engagementJob(partner, "vat_monthly", "2035-01", first)
        val second = someone()
        engagementJob(partner, "vat_monthly", "2034-12", second)
        newJob(partner, extra = mapOf("serviceKey" to "vat_monthly", "period" to "2035-01"))
        val template = create("job-templates", partner, vatTemplate())
        create("job-templates", partner, vatTemplate(mapOf("name" to "Unknown rule", "dueRule" to "no_such_rule")))

        generate(accountant(firm), "2035-02-01").status shouldBe 403
        val run = generate(partner, "2035-02-01")
        run.status shouldBe 200
        run.body!!["created"].asInt() shouldBe 3
        run.body!!["existing"].asInt() shouldBe 1
        run.body!!["templates"].asInt() shouldBe 2
        run.body!!["missingRules"].map { it.asText() } shouldContainExactly listOf("no_such_rule")
        rulePacks.tokens.last() shouldBe partner.token

        val again = generate(partner, "2035-02-01")
        again.body!!["created"].asInt() shouldBe 0
        again.body!!["existing"].asInt() shouldBe 4

        val jobs = get("jobs?period=2035-02&sort=due", partner).body!!["items"].filter { it["data"]["engagementId"]?.asText() == first }
        jobs.size shouldBe 1
        val job = jobs[0]
        job["data"]["title"].asText() shouldBe "VAT monthly 2035-02"
        job["data"]["due"].asText() shouldBe "2035-03-14"
        job["data"]["clientId"].asText() shouldBe known.body!!["data"]["clientId"].asText()
        job["status"]["key"].asText() shouldBe "waiting"
        val jobId = job["id"].asText()
        get("checklists/$jobId", partner).body!!["items"].map { it["text"].asText() } shouldContainExactly
            listOf("Collect the invoices", "Reconcile the bank")
        val tasks = get("tasks?job=$jobId", partner).body!!["items"]
        tasks.size() shouldBe 1
        tasks[0]["data"]["due"].asText() shouldBe "2035-03-11"
        tasks[0]["data"]["source"].asText() shouldBe "template"
        tasks[0]["data"]["templateKey"].asText() shouldStartWith "recurring:${template.id}@"
        get("jobs/$jobId/history", partner).body!!["items"].last()["actorId"].asText() shouldBe partner.sub

        val task = tasks[0]
        delete("tasks/${task["id"].asText()}", partner, "\"${task["version"].asInt()}\"").status shouldBe 204
        val generated = get("jobs/$jobId", partner)
        delete("jobs/$jobId", partner, generated.ifMatch()).status shouldBe 204
        generate(partner, "2035-02-01").body!!["created"].asInt() shouldBe 0
        generate(partner(newFirm()), "2035-02-01").body!!["templates"].asInt() shouldBe 0
    }

    @Test
    fun `a template without a rule counts its own days after the period, and a paused one makes nothing`() {
        val firm = newFirm()
        val partner = partner(firm)
        engagementJob(partner, "payroll_review", "2036")
        val body =
            mapOf(
                "name" to "Payroll review",
                "serviceKey" to "payroll_review",
                "recurrence" to "quarterly",
                "dueDaysAfterPeriod" to 10,
                "leadDays" to 20,
            )
        val template = create("job-templates", partner, body)
        val paused = move("job-templates/${template.id}", partner, template.ifMatch(), "paused")
        generate(partner, "2037-04-01").body!!["templates"].asInt() shouldBe 0
        move("job-templates/${template.id}", partner, paused.ifMatch(), "active")
        val run = generate(partner, "2037-04-01")
        run.body!!["created"].asInt() shouldBe 1
        run.body!!["missingRules"].size() shouldBe 0
        val made = get("jobs?period=2037-Q1", partner).body!!["items"]
        made.size() shouldBe 1
        made[0]["data"]["due"].asText() shouldBe "2037-04-10"
        generate(partner, "1999-01-01").status shouldBe 400
    }
}
