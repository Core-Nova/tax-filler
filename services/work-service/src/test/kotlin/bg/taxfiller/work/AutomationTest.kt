package bg.taxfiller.work

import bg.taxfiller.messaging.Event
import bg.taxfiller.messaging.NotifyContract
import bg.taxfiller.messaging.PracticeEvents
import bg.taxfiller.messaging.ProposalSigned
import bg.taxfiller.messaging.WorkEvents
import bg.taxfiller.records.AbsenceCover
import bg.taxfiller.work.service.AutomationEngine
import bg.taxfiller.work.service.AutomationRules
import bg.taxfiller.work.service.DeadlineReminders
import io.kotest.matchers.collections.shouldContainExactly
import io.kotest.matchers.collections.shouldContainExactlyInAnyOrder
import io.kotest.matchers.shouldBe
import org.junit.jupiter.api.Test
import org.springframework.beans.factory.annotation.Autowired
import java.time.LocalDate
import java.util.UUID

/** Automation rules: the record pattern, the rule language's checks, and runs at once, later and again. */
class AutomationTest : WorkTestBase() {
    @Autowired lateinit var engine: AutomationEngine

    @Autowired lateinit var reminders: DeadlineReminders

    private fun rule(
        event: String,
        conditions: List<Map<String, Any?>> = emptyList(),
        action: Map<String, Any?> = notifyMembers(),
        extra: Map<String, Any?> = emptyMap(),
    ): Map<String, Any?> =
        mapOf("name" to "Example rule", "trigger" to mapOf("event" to event), "conditions" to conditions, "action" to action) + extra

    private fun notifyMembers() =
        mapOf("command" to "notify.requested", "params" to mapOf("eventKey" to "work.example", "recipients" to "job_members"))

    private fun runs(automationId: String): List<Pair<String?, Boolean>> =
        inFirm(null) {
            jdbc
                .sql("select outcome, fired_at is null as waiting from automation_run where automation_id = ? order by due_at, id")
                .param(UUID.fromString(automationId))
                .query { rs, _ -> rs.getString("outcome") to rs.getBoolean("waiting") }
                .list()
        }

    private fun runsIn(
        firm: String,
        automationId: String,
    ): List<Pair<String?, Boolean>> =
        inFirm(firm) {
            jdbc
                .sql("select outcome, fired_at is null as waiting from automation_run where automation_id = ? order by due_at, id")
                .param(UUID.fromString(automationId))
                .query { rs, _ -> rs.getString("outcome") to rs.getBoolean("waiting") }
                .list()
        }

    private val dueCalls =
        java.util.concurrent.atomic
            .AtomicLong()

    /** Makes every waiting run of [automationId] due now; each call a millisecond later than the last, so runs keep their order. */
    private fun makeDue(
        firm: String,
        automationId: String,
    ) = inFirm(firm) {
        jdbc
            .sql("update automation_run set due_at = ? where automation_id = ? and fired_at is null")
            .param(java.sql.Timestamp.from(TEST_NOW.minusSeconds(60).plusMillis(dueCalls.incrementAndGet())))
            .param(UUID.fromString(automationId))
            .update()
    }

    @Test
    fun `rules are managed with automation manage, checked, paused and resumed`() {
        val firm = newFirm()
        val partner = partner(firm)
        val key = someone()
        var automation = create("automations", partner, rule("job.status_changed"), key)
        automation.status shouldBe 201
        automation.body!!["status"]["key"].asText() shouldBe "on"
        create("automations", partner, rule("job.status_changed"), key).id shouldBe automation.id
        create("automations", accountant(firm), rule("job.status_changed")).status shouldBe 403
        get("automations/${automation.id}", accountant(firm)).status shouldBe 403
        get("automations/${automation.id}", partner(newFirm())).status shouldBe 404
        create("automations", partner, rule("job.exploded")).body!!["errors"][0]["field"].asText() shouldBe "trigger.event"
        create("automations", partner, rule("job.status_changed", action = mapOf("command" to "rm.rf")))
            .body!!["errors"][0]["field"]
            .asText() shouldBe "action.command"
        create(
            "automations",
            partner,
            rule("job.status_changed", action = mapOf("command" to "notify.requested", "params" to mapOf("eventKey" to "work.example"))),
        ).body!!["errors"][0]["field"].asText() shouldBe "action.params.recipients"
        create("automations", partner, rule("job.status_changed", listOf(mapOf("field" to "to", "op" to "in", "value" to "filed"))))
            .body!!["errors"][0]["field"]
            .asText() shouldBe "conditions[0].value"

        automation = move("automations/${automation.id}", partner, automation.ifMatch(), "off").also { it.status shouldBe 200 }
        patch("automations/${automation.id}", partner, "\"1\"", mapOf("name" to "Example renamed")).code shouldBe "record_changed"
        automation = patch("automations/${automation.id}", partner, automation.ifMatch(), mapOf("name" to "Example renamed"))
        automation = move("automations/${automation.id}", partner, automation.ifMatch(), "on").also { it.status shouldBe 200 }
        historyMoves("automations/${automation.id}", partner) shouldContainExactly listOf("on", "-", "off", "-")
        get("automations?status=on&q=renamed", partner).body!!["items"].size() shouldBe 1
        delete("automations/${automation.id}", partner, automation.ifMatch()).status shouldBe 204
    }

    @Test
    fun `a rule runs at once on its event when its conditions hold, and issues its command through the outbox`() {
        val firm = newFirm()
        val partner = partner(firm)
        val preparer = accountant(firm)
        val conditions = listOf(mapOf("field" to "to", "op" to "eq", "value" to "in_progress"))
        val automation = create("automations", partner, rule("job.status_changed", conditions))
        val job = newJob(partner, extra = mapOf("preparerId" to preparer.sub, "title" to "Example Secret Title"))
        var moved = move("jobs/${job.id}", partner, job.ifMatch(), "in_progress")
        moved = move("jobs/${job.id}", partner, moved.ifMatch(), "waiting")
        runsIn(firm, automation.id).map { it.first } shouldContainExactly listOf("issued", "skipped")
        val sent = outboxWhere(NotifyContract.REQUESTED, "eventKey", "work.example").filter { it["firmId"].asText() == firm }
        sent.size shouldBe 1
        sent[0]["recipientIds"].map { it.asText() } shouldContainExactly listOf(preparer.sub)
        sent[0]["recipientAudience"].asText() shouldBe "member"
        sent[0]["refs"]["jobId"].asText() shouldBe job.id
        sent[0]["refs"]["automationId"].asText() shouldBe automation.id
        sent[0].toString().contains("Example Secret Title") shouldBe false
        runs(automation.id).size shouldBe 0
    }

    private fun notify(vararg params: Pair<String, Any?>) = mapOf("command" to "notify.requested", "params" to mapOf(*params))

    private fun sentBy(automation: Answer) =
        listOf(AutomationRules.MEMBER_NOTICE, AutomationRules.CONTACT_NOTICE)
            .flatMap { outboxWhere(NotifyContract.REQUESTED, "eventKey", it) }
            .filter { it["refs"]["automationId"]?.asText() == automation.id }

    @Test
    fun `a rule names no notice, its recipients decide which one is sent`() {
        val firm = newFirm()
        val partner = partner(firm)
        val client = someone()
        val contact = contact(firm, client, listOf("upload"))
        val team = create("automations", partner, rule("job.assigned", action = notify("recipients" to "job_members")))
        team.body!!["data"]["action"]["params"]["eventKey"].asText() shouldBe "work.automation"
        val contacts = notify("eventKey" to "work.automation", "recipients" to "client_contacts", "right" to "upload")
        val outside = create("automations", partner, rule("job.assigned", action = contacts))
        outside.body!!["data"]["action"]["params"]["eventKey"].asText() shouldBe "work.automation_contact"
        newJob(partner, extra = mapOf("clientId" to client, "preparerId" to partner.sub))
        sentBy(team).single()["recipientIds"].map { it.asText() } shouldContainExactly listOf(partner.sub)
        sentBy(outside).single()["recipientIds"].map { it.asText() } shouldContainExactly listOf(contact.sub)
    }

    @Test
    fun `a near deadline starts a rule, and one that waited sees that the deadline is met`() {
        val firm = newFirm()
        val me = partner(firm).also { joined(it) }
        val today = LocalDate.ofInstant(TEST_NOW, AbsenceCover.FIRM_ZONE)
        val dayBefore = listOf(mapOf("field" to "days", "op" to "lte", "value" to 1))
        val soon = create("automations", me, rule("deadline.due_soon", dayBefore, notify("recipients" to "job_members")))
        val stillOpen = listOf(mapOf("field" to "deadlineStatus", "op" to "ne", "value" to "met"))
        val waits = mapOf("trigger" to mapOf("event" to "deadline.missed", "afterDays" to 2))
        val missed = create("automations", me, rule("deadline.missed", stillOpen, notify("recipients" to "job_members"), waits))
        val job = newJob(me, extra = mapOf("preparerId" to me.sub))
        val passed =
            listOf(1L, 5L, -1L)
                .map { days ->
                    val body =
                        mapOf(
                            "entityId" to someone(),
                            "ruleKey" to "example-return",
                            "title" to "Example",
                            "due" to today.plusDays(days).toString(),
                            "jobId" to job.id,
                        )
                    create("deadlines", me, body).also { it.status shouldBe 201 }
                }.last()
        reminders.sweep()
        runsIn(firm, soon.id).map { it.first } shouldContainExactlyInAnyOrder listOf("issued", "skipped")
        sentBy(soon).single()["recipientIds"].map { it.asText() } shouldContainExactly listOf(me.sub)
        runsIn(firm, missed.id) shouldContainExactly listOf(null to true)
        move("deadlines/${passed.id}", me, passed.ifMatch(), "met").status shouldBe 200
        makeDue(firm, missed.id)
        while (engine.sweep(100) > 0) {
            // fire every due run, other tests' included
        }
        runsIn(firm, missed.id).map { it.first } shouldContainExactly listOf("skipped")
    }

    @Test
    fun `a rule with afterDays waits, checks the job's status then, repeats, and stops when paused`() {
        val firm = newFirm()
        val partner = partner(firm)
        val conditions =
            listOf(
                mapOf("field" to "to", "op" to "eq", "value" to "in_progress"),
                mapOf("field" to "jobStatus", "op" to "in", "value" to listOf("in_progress")),
            )
        val automation =
            create(
                "automations",
                partner,
                rule(
                    "job.status_changed",
                    conditions,
                    extra =
                        mapOf(
                            "trigger" to mapOf("event" to "job.status_changed", "afterDays" to 3),
                            "repeatEveryDays" to 3,
                        ),
                ),
            )
        val job = newJob(partner, extra = mapOf("preparerId" to partner(firm).sub))
        move("jobs/${job.id}", partner, job.ifMatch(), "in_progress").status shouldBe 200
        runsIn(firm, automation.id) shouldContainExactly listOf(null to true)
        engine.sweep(100)
        runsIn(firm, automation.id) shouldContainExactly listOf(null to true)
        makeDue(firm, automation.id)
        while (engine.sweep(100) > 0) {
            // fire every due run, other tests' included
        }
        runsIn(firm, automation.id) shouldContainExactly listOf("issued" to false, null to true)
        val current = get("automations/${automation.id}", partner)
        move("automations/${automation.id}", partner, current.ifMatch(), "off").status shouldBe 200
        makeDue(firm, automation.id)
        while (engine.sweep(100) > 0) {
            // fire every due run
        }
        runsIn(firm, automation.id).map { it.first } shouldContainExactly listOf("issued", "cancelled")
    }

    @Test
    fun `a signed proposal can make a job through work create_from_template`() {
        val firm = newFirm()
        val partner = partner(firm)
        val action = mapOf("command" to "work.create_from_template", "params" to mapOf("serviceKey" to "onboarding", "period" to "2027"))
        val automation = create("automations", partner, rule("proposal.signed", action = action))
        val client = UUID.randomUUID()
        val signed = ProposalSigned(UUID.randomUUID(), TEST_NOW, UUID.fromString(firm), null, UUID.randomUUID(), client, emptyList())
        val event = Event(PracticeEvents.PROPOSAL_SIGNED, json.writeValueAsBytes(signed), signed.eventId.toString(), 1)
        practice.onProposalSigned(event)
        practice.onProposalSigned(event)
        runsIn(firm, automation.id).map { it.first } shouldContainExactly listOf("issued")
        val commands = outboxWhere(WorkEvents.CREATE_FROM_TEMPLATE, "clientId", client.toString())
        commands.size shouldBe 1
        commands[0]["serviceKey"].asText() shouldBe "onboarding"
        commands[0]["templateId"].asText() shouldBe automation.id
        commands[0]["source"].asText() shouldBe "automation"
        listOf(commands[0]["period"].asText()) shouldContainExactlyInAnyOrder listOf("2027")
    }
}
