package bg.taxfiller.work

import io.kotest.matchers.shouldBe
import org.junit.jupiter.api.Test

/** The checklist of a job: its own version, who ticked a step, the job's access and its filed lock. */
class ChecklistTest : WorkTestBase() {
    private fun steps(vararg steps: Pair<String, Boolean>) = mapOf("items" to steps.map { mapOf("text" to it.first, "done" to it.second) })

    @Test
    fun `steps are replaced with If-Match, ticking records who and when, and the job's history names the change`() {
        val firm = newFirm()
        val accountant = accountant(firm)
        val job = newJob(accountant)
        val empty = get("checklists/${job.id}", accountant)
        empty.status shouldBe 200
        empty.etag shouldBe "\"1\""
        empty.body!!["items"].size() shouldBe 0
        empty.body!!["lock"].isNull shouldBe true

        val saved = put("checklists/${job.id}", accountant, "\"1\"", steps("Book sales" to true, "Reconcile the bank" to false))
        saved.status shouldBe 200
        saved.etag shouldBe "\"2\""
        val ticked = saved.body!!["items"][0]
        ticked["doneBy"].asText() shouldBe accountant.sub
        ticked.has("doneAt") shouldBe true
        saved.body!!["items"][1].has("doneBy") shouldBe false

        val other = accountant(firm)
        val again = put("checklists/${job.id}", other, "\"2\"", steps("Book sales" to true, "Reconcile the bank" to true))
        again.body!!["items"][0]["doneBy"].asText() shouldBe accountant.sub
        again.body!!["items"][1]["doneBy"].asText() shouldBe other.sub
        put("checklists/${job.id}", other, "\"2\"", steps("Book sales" to false)).code shouldBe "record_changed"
        put("checklists/${job.id}", other, null, steps("Book sales" to false)).status shouldBe 428
        put("checklists/${job.id}", other, "\"3\"", steps("Book sales" to true, "Reconcile the bank" to true)).etag shouldBe "\"3\""
        put("checklists/${job.id}", other, "\"3\"", mapOf("items" to listOf(mapOf("text" to "", "done" to true)))).status shouldBe 400

        val history = get("jobs/${job.id}/history", accountant).body!!["items"]
        history[0]["changes"][0].asText() shouldBe "checklist"
        history.toString().contains("Book sales") shouldBe false
    }

    @Test
    fun `a checklist is hidden like its job, written only with job write, and locked when the job is filed`() {
        val firm = newFirm()
        val preparer = accountant(firm)
        val reviewer = accountant(firm)
        get("checklists/${someone()}", preparer).status shouldBe 404
        var job = newJob(preparer, extra = mapOf("preparerId" to preparer.sub))
        get("checklists/${job.id}", partner(newFirm())).status shouldBe 404
        put("checklists/${job.id}", member(firm, "reception"), "\"1\"", steps("Step" to true)).status shouldBe 403
        job = move("jobs/${job.id}", preparer, job.ifMatch(), "in_progress")
        job = move("jobs/${job.id}", preparer, job.ifMatch(), "review", mapOf("reviewerId" to reviewer.sub))
        job = move("jobs/${job.id}", reviewer, job.ifMatch(), "ready_to_file")
        move("jobs/${job.id}", reviewer, job.ifMatch(), "filed", mapOf("nraNumber" to "N-2", "filedAt" to "2026-12-10T10:00:00+02:00"))
            .status shouldBe 200
        get("checklists/${job.id}", preparer).body!!["lock"]["reason"].asText() shouldBe "job_filed"
        put("checklists/${job.id}", preparer, "\"1\"", steps("Step" to true)).run {
            status shouldBe 409
            code shouldBe "record_locked"
        }
    }
}
