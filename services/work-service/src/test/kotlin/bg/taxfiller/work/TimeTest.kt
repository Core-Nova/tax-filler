package bg.taxfiller.work

import bg.taxfiller.messaging.WorkEvents
import io.kotest.matchers.collections.shouldContainExactly
import io.kotest.matchers.shouldBe
import org.junit.jupiter.api.Test

/** Time entries and weekly timesheets: logging, the week's totals, submit, approve, send back, locks and access. */
class TimeTest : WorkTestBase() {
    private fun entry(
        memberId: String,
        extra: Map<String, Any?> = emptyMap(),
    ): Map<String, Any?> = mapOf("memberId" to memberId, "date" to "2026-12-08", "minutes" to 90, "note" to "Example work") + extra

    @Test
    fun `a member logs time on a job, the job's hours and the week's totals follow`() {
        val firm = newFirm()
        val accountant = accountant(firm)
        val job = newJob(accountant, extra = mapOf("budgetHours" to 10))
        val key = someone()
        val first = create("time-entries", accountant, entry(accountant.sub, mapOf("jobId" to job.id, "week" to "1999-W01")), key)
        first.status shouldBe 201
        first.body!!["data"]["week"].asText() shouldBe "2026-W50"
        first.body!!["data"]["clientId"].asText() shouldBe job.body!!["data"]["clientId"].asText()
        first.body!!["data"]["billable"].asBoolean() shouldBe true
        first.body!!["status"]["key"].asText() shouldBe "open"
        first.body!!["actions"].map { it["key"].asText() } shouldContainExactly listOf("edit", "delete")
        create("time-entries", accountant, entry(accountant.sub, mapOf("jobId" to job.id, "week" to "1999-W01")), key).id shouldBe first.id
        create("time-entries", accountant, entry(accountant.sub, mapOf("billable" to false, "minutes" to 30))).status shouldBe 201
        get("jobs/${job.id}", accountant).body!!["data"]["spentHours"].decimalValue().toDouble() shouldBe 1.5

        val edited = patch("time-entries/${first.id}", accountant, first.ifMatch(), mapOf("minutes" to 120))
        edited.status shouldBe 200
        patch("time-entries/${first.id}", accountant, first.ifMatch(), mapOf("minutes" to 60)).code shouldBe "record_changed"
        patch("time-entries/${first.id}", accountant, edited.ifMatch(), mapOf("memberId" to someone()))
            .body!!["errors"][0]["code"]
            .asText() shouldBe "immutable"
        create("time-entries", accountant, entry(accountant.sub, mapOf("jobId" to job.id, "clientId" to someone())))
            .body!!["errors"][0]["code"]
            .asText() shouldBe "not_job_client"
        get("jobs/${job.id}", accountant).body!!["data"]["spentHours"].decimalValue().toDouble() shouldBe 2.0
        get("jobs/${job.id}/history", accountant).body!!["items"][0]["changes"][0].asText() shouldBe "spentHours"
        delete("jobs/${job.id}", accountant, get("jobs/${job.id}", accountant).ifMatch()).body!!["reason"].asText() shouldBe
            "has_time_entries"

        val week = get("timesheets/${accountant.sub}/2026-W50", accountant)
        week.status shouldBe 200
        week.body!!["data"]["totalMinutes"].asInt() shouldBe 150
        week.body!!["data"]["billableMinutes"].asInt() shouldBe 120
        week.body!!["data"]["entryIds"].size() shouldBe 2
        week.body!!["links"]["self"].asText() shouldBe "/v1/timesheets/${accountant.sub}/2026-W50"
        get("time-entries?member=${accountant.sub}&week=2026-W50&job=${job.id}", accountant).body!!["items"].size() shouldBe 1
        get("time-entries?week=2026-W99", accountant).body!!["errors"][0]["field"].asText() shouldBe "week"

        val changed = outboxWhere(WorkEvents.TIME_ENTRY_CHANGED, "timeEntryId", first.id)
        changed.map { it["minutes"].asInt() } shouldContainExactly listOf(90, 120)
        changed[1]["memberId"].asText() shouldBe accountant.sub
        changed[1]["jobId"].asText() shouldBe job.id
        changed[1]["date"].asText() shouldBe "2026-12-08"
        changed[1]["billable"].asBoolean() shouldBe true
        changed[1]["deleted"].asBoolean() shouldBe false
        changed[1].has("note") shouldBe false
        val other =
            get("time-entries?member=${accountant.sub}&week=2026-W50", accountant)
                .body!!["items"]
                .first { it["id"].asText() != first.id }["id"]
                .asText()
        delete("time-entries/$other", accountant, get("time-entries/$other", accountant).ifMatch()).status shouldBe 204
        outboxWhere(WorkEvents.TIME_ENTRY_CHANGED, "timeEntryId", other).last()["deleted"].asBoolean() shouldBe true
    }

    @Test
    fun `time for another member needs time approve, and other members' weeks are hidden without it`() {
        val firm = newFirm()
        val accountant = accountant(firm)
        val colleague = accountant(firm)
        val partner = partner(firm)
        create("time-entries", accountant, entry(colleague.sub)).code shouldBe "partner_only"
        create("time-entries", partner, entry(colleague.sub)).status shouldBe 201
        get("timesheets/${colleague.sub}/2026-W50", accountant).status shouldBe 404
        get("timesheets/${colleague.sub}/2026-W50/history", accountant).status shouldBe 404
        get("timesheets/${colleague.sub}/2026-W50", partner).body!!["data"]["totalMinutes"].asInt() shouldBe 90
        get("timesheets/${colleague.sub}/2026-W50", colleague).status shouldBe 200
        get("timesheets/${colleague.sub}/2026-W60", colleague).body!!["errors"][0]["field"].asText() shouldBe "week"
        get("timesheets", accountant).status shouldBe 403
        val reception = member(firm, "reception")
        create("time-entries", reception, entry(reception.sub)).status shouldBe 403
        get("timesheets/${reception.sub}/2026-W50", reception).status shouldBe 403
    }

    @Test
    fun `a submitted week locks its entries, is sent back with a note and approved by someone else`() {
        val firm = newFirm()
        val accountant = accountant(firm)
        val partner = partner(firm)
        val entry = create("time-entries", accountant, entry(accountant.sub))
        val path = "timesheets/${accountant.sub}/2026-W50"
        var week = get(path, accountant)
        week.body!!["actions"].map { it["key"].asText() } shouldContainExactly listOf("submit")
        postAt("$path/submit", partner, week.ifMatch(), null).code shouldBe "permission_missing"
        postAt("$path/submit", accountant, null, null).status shouldBe 428
        postAt("$path/submit", accountant, "\"9\"", null).code shouldBe "record_changed"
        week = postAt("$path/submit", accountant, week.ifMatch(), null).also { it.status shouldBe 200 }
        week.body!!["status"]["key"].asText() shouldBe "submitted"
        week.body!!["lock"]["reason"].asText() shouldBe "timesheet_submitted"
        week.body!!["data"].has("submittedAt") shouldBe true
        week.body!!["actions"].size() shouldBe 0
        postAt("$path/approve", accountant, week.ifMatch(), null).status shouldBe 403

        val locked = get("time-entries/${entry.id}", accountant)
        locked.body!!["lock"]["reason"].asText() shouldBe "timesheet_submitted"
        patch("time-entries/${entry.id}", accountant, locked.ifMatch(), mapOf("minutes" to 10)).body!!["lockReason"].asText() shouldBe
            "timesheet_submitted"
        delete("time-entries/${entry.id}", accountant, locked.ifMatch()).code shouldBe "record_locked"
        create("time-entries", accountant, entry(accountant.sub, mapOf("date" to "2026-12-09"))).code shouldBe "record_locked"
        create("time-entries", accountant, entry(accountant.sub, mapOf("date" to "2026-12-15"))).status shouldBe 201

        get("timesheets?status=submitted&member=${accountant.sub}", partner).body!!["items"].size() shouldBe 1
        get(path, partner).body!!["actions"].map { it["key"].asText() } shouldContainExactly listOf("approve", "sendback")
        week =
            postAt("$path/sendback", partner, week.ifMatch(), mapOf("comment" to "Split the example hours")).also { it.status shouldBe 200 }
        week.body!!["status"]["key"].asText() shouldBe "open"
        get("$path/history", accountant).body!!["items"][0]["note"].asText() shouldBe "Split the example hours"
        get("time-entries/${entry.id}", accountant).body!!["status"]["key"].asText() shouldBe "open"

        week = postAt("$path/submit", accountant, week.ifMatch(), null)
        week = postAt("$path/approve", partner, week.ifMatch(), null).also { it.status shouldBe 200 }
        week.body!!["data"]["approvedBy"].asText() shouldBe partner.sub
        get("time-entries/${entry.id}", accountant).body!!["status"]["key"].asText() shouldBe "approved"
        historyMoves(path, accountant) shouldContainExactly listOf("approved", "submitted", "open", "submitted", "-")
        outboxWhere(WorkEvents.TIMESHEET_SUBMITTED, "memberId", accountant.sub).size shouldBe 2
        val approved = outboxWhere(WorkEvents.TIMESHEET_APPROVED, "memberId", accountant.sub)
        approved.size shouldBe 1
        approved[0]["week"].asText() shouldBe "2026-W50"
        (approved[0]["minutes"].asInt() > 0) shouldBe true
        approved[0].has("note") shouldBe false
    }

    @Test
    fun `nobody approves their own week`() {
        val firm = newFirm()
        val partner = partner(firm)
        val path = "timesheets/${partner.sub}/2026-W50"
        var week = get(path, partner)
        week = postAt("$path/submit", partner, week.ifMatch(), null)
        postAt("$path/approve", partner, week.ifMatch(), null).code shouldBe "reviewer_must_differ"
        postAt("$path/approve", partner(firm), week.ifMatch(), null).status shouldBe 200
    }

    @Test
    fun `another firm's and a restricted client's time is 404`() {
        val firm = newFirm()
        val accountant = accountant(firm)
        val client = someone()
        val entry = create("time-entries", accountant, entry(accountant.sub, mapOf("clientId" to client)))
        entry.status shouldBe 201
        get("time-entries/${entry.id}", partner(newFirm())).status shouldBe 404
        patch("time-entries/${entry.id}", partner(newFirm()), entry.ifMatch(), mapOf("minutes" to 5)).status shouldBe 404
        restrict(firm, client, accountant.sub)
        get("time-entries/${entry.id}", accountant(firm)).status shouldBe 404
        get("time-entries?member=${accountant.sub}", accountant(firm)).body!!["items"].size() shouldBe 0
        get("time-entries/${entry.id}", accountant).status shouldBe 200
        get("timesheets/${accountant.sub}/2026-W50", partner(newFirm())).body!!["data"]["totalMinutes"].asInt() shouldBe 0
    }
}
