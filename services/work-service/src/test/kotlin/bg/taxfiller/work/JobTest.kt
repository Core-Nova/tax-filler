package bg.taxfiller.work

import bg.taxfiller.messaging.WorkEvents
import io.kotest.matchers.collections.shouldContainExactly
import io.kotest.matchers.collections.shouldContainExactlyInAnyOrder
import io.kotest.matchers.shouldBe
import org.junit.jupiter.api.Test

/** Jobs: the record pattern, access, the pipeline with its guards and lock, events and history. */
class JobTest : WorkTestBase() {
    @Test
    fun `a job is created, read, listed and edited with If-Match, and a retry with the same key makes nothing new`() {
        val firm = newFirm()
        val accountant = accountant(firm)
        val client = someone()
        val key = someone()
        val body = jobBody(client, mapOf("preparerId" to accountant.sub, "budgetHours" to 2))
        val created = create("jobs", accountant, body, key)
        created.status shouldBe 201
        created.etag shouldBe "\"1\""
        created.body!!["status"]["key"].asText() shouldBe "waiting"
        created.body!!["data"]["clientId"].asText() shouldBe client
        created.body!!["actions"].map { it["key"].asText() } shouldContainExactly listOf("start", "edit", "delete")
        create("jobs", accountant, body, key).id shouldBe created.id
        create("jobs", accountant, body + ("title" to "Other title"), key).status shouldBe 422

        get("jobs/${created.id}", accountant).etag shouldBe "\"1\""
        val list = get("jobs?client=$client", accountant).body!!
        list["items"].map { it["id"].asText() } shouldContainExactly listOf(created.id)
        list["counts"]["waiting"].asInt() shouldBe 1
        get("jobs?assignee=${accountant.sub}&period=2026-11&sort=-due", accountant).body!!["items"].size() shouldBe 1
        get("jobs?sort=nope", accountant).code shouldBe "validation_failed"

        val edited = patch("jobs/${created.id}", accountant, created.ifMatch(), mapOf("due" to "2026-12-14", "nraNumber" to "ignored"))
        edited.status shouldBe 200
        edited.version shouldBe 2
        edited.body!!["data"].has("nraNumber") shouldBe false
        patch("jobs/${created.id}", accountant, created.ifMatch(), mapOf("due" to "2026-12-15")).run {
            status shouldBe 409
            code shouldBe "record_changed"
        }
        patch("jobs/${created.id}", accountant, null, mapOf("due" to "2026-12-15")).status shouldBe 428
        patch("jobs/${created.id}", accountant, edited.ifMatch(), mapOf("clientId" to someone())).code shouldBe "validation_failed"
        val history = get("jobs/${created.id}/history", accountant).body!!["items"]
        history.map { it["kind"].asText() } shouldContainExactly listOf("edited", "created")
        history[0]["changes"].map { it.asText() } shouldContainExactly listOf("due")
        val planned = outboxWhere(WorkEvents.JOB_PLANNED, "jobId", created.id)
        planned.map { it.path("due").asText("") } shouldContainExactly listOf("", "2026-12-14")
        planned.map { it["budgetHours"].decimalValue().toInt() } shouldContainExactly listOf(2, 2)
        planned[1]["preparerId"].asText() shouldBe accountant.sub
        planned[1]["status"].asText() shouldBe "waiting"
        planned[1].has("title") shouldBe false
    }

    @Test
    fun `another firm's job and a restricted client's job are 404, and reception may read but not write`() {
        val firm = newFirm()
        val partner = partner(firm)
        val job = newJob(partner)
        val stranger = partner(newFirm())
        get("jobs/${job.id}", stranger).status shouldBe 404
        patch("jobs/${job.id}", stranger, job.ifMatch(), mapOf("due" to "2026-12-01")).status shouldBe 404
        get("jobs", stranger).body!!["items"].size() shouldBe 0

        val reception = member(firm, "reception")
        get("jobs/${job.id}", reception).status shouldBe 200
        create("jobs", reception, jobBody(someone())).run {
            status shouldBe 403
            code shouldBe "permission_missing"
        }
        patch("jobs/${job.id}", reception, job.ifMatch(), mapOf("due" to "2026-12-01")).status shouldBe 403
        move("jobs/${job.id}", reception, job.ifMatch(), "in_progress").status shouldBe 403

        val restricted = someone()
        val assigned = accountant(firm)
        val outsider = accountant(firm)
        val hidden = newJob(assigned, restricted)
        restrict(firm, restricted, assigned.sub)
        get("jobs/${hidden.id}", assigned).status shouldBe 200
        get("jobs/${hidden.id}", outsider).status shouldBe 404
        get("jobs/${hidden.id}", partner).status shouldBe 200
        get("jobs?client=$restricted", outsider).body!!["items"].size() shouldBe 0
        get("jobs?client=$restricted", assigned).body!!["items"].size() shouldBe 1
        create("jobs", outsider, jobBody(restricted)).run {
            status shouldBe 400
            body!!["errors"][0]["field"].asText() shouldBe "clientId"
        }
    }

    @Test
    fun `the pipeline runs from waiting to filed, the reviewer is never the preparer, and a filed job is locked`() {
        val firm = newFirm()
        val preparer = accountant(firm)
        val reviewer = accountant(firm)
        val assistant = member(firm, "assistant")
        var job = newJob(preparer, extra = mapOf("preparerId" to preparer.sub))
        job = move("jobs/${job.id}", preparer, job.ifMatch(), "in_progress").also { it.status shouldBe 200 }
        move("jobs/${job.id}", preparer, job.ifMatch(), "review", mapOf("reviewerId" to preparer.sub)).run {
            status shouldBe 403
            code shouldBe "reviewer_must_differ"
        }
        job = move("jobs/${job.id}", preparer, job.ifMatch(), "review", mapOf("reviewerId" to reviewer.sub)).also { it.status shouldBe 200 }
        job.body!!["data"]["reviewerId"].asText() shouldBe reviewer.sub
        job.body!!["actions"].map { it["key"].asText() } shouldContainExactly listOf("edit", "delete")
        move("jobs/${job.id}", preparer, job.ifMatch(), "ready_to_file").code shouldBe "reviewer_must_differ"
        move("jobs/${job.id}", assistant, job.ifMatch(), "ready_to_file").code shouldBe "permission_missing"
        job =
            move("jobs/${job.id}", reviewer, job.ifMatch(), "in_progress", mapOf("comment" to "Check the totals")).also {
                it.status shouldBe
                    200
            }
        job = move("jobs/${job.id}", preparer, job.ifMatch(), "review").also { it.status shouldBe 200 }
        job = move("jobs/${job.id}", reviewer, job.ifMatch(), "client_approval").also { it.status shouldBe 200 }
        job = move("jobs/${job.id}", reviewer, job.ifMatch(), "ready_to_file").also { it.status shouldBe 200 }
        move("jobs/${job.id}", reviewer, job.ifMatch(), "filed", mapOf("filedAt" to "2026-12-10T09:30:00Z")).run {
            status shouldBe 400
            body!!["errors"][0]["field"].asText() shouldBe "input.nraNumber"
        }
        move("jobs/${job.id}", assistant, job.ifMatch(), "filed", mapOf("nraNumber" to "N-1", "filedAt" to "2026-12-10T09:30:00Z"))
            .code shouldBe "permission_missing"
        move("jobs/${job.id}", reviewer, job.ifMatch(), "waiting").code shouldBe "transition_not_allowed"
        job =
            move("jobs/${job.id}", reviewer, job.ifMatch(), "filed", mapOf("nraNumber" to "N-0001", "filedAt" to "2026-12-10T09:30:00Z"))
                .also { it.status shouldBe 200 }
        job.body!!["data"]["nraNumber"].asText() shouldBe "N-0001"
        job.body!!["data"]["filedAt"].asText() shouldBe "2026-12-10T09:30:00Z"
        job.body!!["lock"]["reason"].asText() shouldBe "job_filed"
        job.body!!["actions"].size() shouldBe 0
        patch("jobs/${job.id}", reviewer, job.ifMatch(), mapOf("due" to "2027-01-01")).run {
            status shouldBe 409
            code shouldBe "record_locked"
            body!!["lockReason"].asText() shouldBe "job_filed"
        }
        move("jobs/${job.id}", reviewer, job.ifMatch(), "in_progress").code shouldBe "record_locked"
        delete("jobs/${job.id}", reviewer, job.ifMatch()).code shouldBe "record_locked"

        historyMoves("jobs/${job.id}", preparer) shouldContainExactly
            listOf("filed", "ready_to_file", "client_approval", "review", "in_progress", "review", "in_progress", "-")
        get("jobs/${job.id}/history", preparer).body!!["items"][4]["note"].asText() shouldBe "Check the totals"
        val moves = outboxWhere(WorkEvents.JOB_STATUS_CHANGED, "jobId", job.id)
        moves.map { it["to"].asText() } shouldContainExactly
            listOf("in_progress", "review", "in_progress", "review", "client_approval", "ready_to_file", "filed")
        moves.last()["memberIds"].map { it.asText() } shouldContainExactlyInAnyOrder listOf(preparer.sub, reviewer.sub)
        moves.last()["preparerId"].asText() shouldBe preparer.sub
        moves.last()["reviewerId"].asText() shouldBe reviewer.sub
        moves.last().has("due") shouldBe true
        moves.forEach { it.toString().contains("N-0001") shouldBe false }
        outboxWhere(WorkEvents.JOB_ASSIGNED, "jobId", job.id).size shouldBe 2
    }

    private fun preparerChangeRefused(
        job: Answer,
        caller: Member,
        to: String?,
    ) = patch("jobs/${job.id}", caller, job.ifMatch(), mapOf("preparerId" to to)).run {
        status shouldBe 400
        body!!["errors"][0]["field"].asText() shouldBe "preparerId"
        body!!["errors"][0]["code"].asText() shouldBe "immutable"
    }

    @Test
    fun `the preparer is locked from review on, until the job is sent back`() {
        val firm = newFirm()
        val preparer = accountant(firm)
        val reviewer = accountant(firm)
        val other = accountant(firm)
        var job = newJob(preparer, extra = mapOf("preparerId" to preparer.sub, "reviewerId" to reviewer.sub))
        job = move("jobs/${job.id}", preparer, job.ifMatch(), "in_progress")
        for (status in listOf("review", "client_approval", "ready_to_file")) {
            val mover = if (status == "review") preparer else reviewer
            job = move("jobs/${job.id}", mover, job.ifMatch(), status).also { it.status shouldBe 200 }
            preparerChangeRefused(job, preparer, other.sub)
            preparerChangeRefused(job, preparer, null)
        }
        val bulk = mapOf("ids" to listOf(job.id), "action" to "assign", "input" to mapOf("preparerId" to other.sub))
        post("jobs/bulk", preparer, bulk).body!!["results"][0]["code"].asText() shouldBe "validation_failed"
        job = get("jobs/${job.id}", preparer)
        job.body!!["data"]["preparerId"].asText() shouldBe preparer.sub

        job = patch("jobs/${job.id}", preparer, job.ifMatch(), mapOf("due" to "2027-01-10", "reviewerId" to other.sub))
        job.status shouldBe 200
        job = move("jobs/${job.id}", reviewer, job.ifMatch(), "review")
        job = move("jobs/${job.id}", reviewer, job.ifMatch(), "in_progress")
        patch("jobs/${job.id}", preparer, job.ifMatch(), mapOf("preparerId" to reviewer.sub)).status shouldBe 200
    }

    @Test
    fun `whoever sends a job with no preparer for review becomes its preparer`() {
        val firm = newFirm()
        val worker = accountant(firm)
        val reviewer = accountant(firm)
        var job = newJob(worker)
        job = move("jobs/${job.id}", worker, job.ifMatch(), "in_progress")
        move("jobs/${job.id}", worker, job.ifMatch(), "review", mapOf("reviewerId" to worker.sub)).code shouldBe "reviewer_must_differ"
        job = move("jobs/${job.id}", worker, job.ifMatch(), "review", mapOf("reviewerId" to reviewer.sub)).also { it.status shouldBe 200 }
        job.body!!["data"]["preparerId"].asText() shouldBe worker.sub
        move("jobs/${job.id}", worker, job.ifMatch(), "ready_to_file").code shouldBe "reviewer_must_differ"
        move("jobs/${job.id}", worker, job.ifMatch(), "client_approval").code shouldBe "reviewer_must_differ"
        move("jobs/${job.id}", reviewer, job.ifMatch(), "ready_to_file").status shouldBe 200
    }

    @Test
    fun `a ready job reopens to review, and an edit naming the preparer as reviewer is refused`() {
        val firm = newFirm()
        val preparer = accountant(firm)
        val reviewer = accountant(firm)
        var job = newJob(preparer, extra = mapOf("preparerId" to preparer.sub, "reviewerId" to reviewer.sub))
        patch("jobs/${job.id}", preparer, job.ifMatch(), mapOf("reviewerId" to preparer.sub)).code shouldBe "reviewer_must_differ"
        job = move("jobs/${job.id}", preparer, job.ifMatch(), "in_progress")
        job = move("jobs/${job.id}", preparer, job.ifMatch(), "review")
        job = move("jobs/${job.id}", reviewer, job.ifMatch(), "ready_to_file")
        job = move("jobs/${job.id}", reviewer, job.ifMatch(), "review").also { it.status shouldBe 200 }
        job.body!!["status"]["key"].asText() shouldBe "review"
    }

    @Test
    fun `a job with tasks is not deleted, one without is, one engagement and period has one job, and fees follow the year`() {
        val firm = newFirm()
        val accountant = accountant(firm)
        val job = newJob(accountant)
        val task = create("tasks", accountant, mapOf("title" to "Collect example statements", "jobId" to job.id))
        task.status shouldBe 201
        delete("jobs/${job.id}", accountant, job.ifMatch()).run {
            status shouldBe 409
            code shouldBe "delete_not_allowed"
            body!!["reason"].asText() shouldBe "has_tasks"
        }
        delete("tasks/${task.id}", accountant, task.ifMatch()).status shouldBe 204
        delete("jobs/${job.id}", accountant, job.ifMatch()).status shouldBe 204
        get("jobs/${job.id}", accountant).status shouldBe 404
        get("jobs/${job.id}/history", accountant).status shouldBe 404

        val engagement = someone()
        newJob(accountant, extra = mapOf("engagementId" to engagement))
        create("jobs", accountant, jobBody(someone(), mapOf("engagementId" to engagement))).code shouldBe "duplicate"
        create("jobs", accountant, jobBody(someone(), mapOf("engagementId" to engagement, "period" to "2026-12"))).status shouldBe 201

        create("jobs", accountant, jobBody(someone(), mapOf("fee" to mapOf("amount" to "120.00", "currency" to "BGN")))).run {
            status shouldBe 400
            body!!["errors"][0]["code"].asText() shouldBe "wrong_currency"
        }
        newJob(accountant, extra = mapOf("period" to "2025-12", "fee" to mapOf("amount" to "120.00", "currency" to "BGN")))
    }

    @Test
    fun `bulk assigns and moves jobs one by one, reporting each id`() {
        val firm = newFirm()
        val partner = partner(firm)
        val accountant = accountant(firm)
        val first = newJob(partner)
        val second = newJob(partner)
        val foreign = newJob(partner(newFirm()))
        val assigned =
            post(
                "jobs/bulk",
                partner,
                mapOf(
                    "ids" to listOf(first.id, second.id, foreign.id),
                    "action" to "assign",
                    "input" to mapOf("preparerId" to accountant.sub),
                ),
            )
        assigned.status shouldBe 200
        assigned.body!!["results"].map { it["ok"].asBoolean() } shouldContainExactly listOf(true, true, false)
        assigned.body!!["results"][2]["code"].asText() shouldBe "not_found"
        get("jobs/${first.id}", partner).body!!["data"]["preparerId"].asText() shouldBe accountant.sub

        val started = post("jobs/bulk", partner, mapOf("ids" to listOf(first.id, second.id), "action" to "start"))
        started.body!!["results"].map { it["ok"].asBoolean() } shouldContainExactly listOf(true, true)
        get("jobs/${second.id}", partner).body!!["status"]["key"].asText() shouldBe "in_progress"
        post("jobs/bulk", partner, mapOf("ids" to listOf(first.id), "action" to "start")).body!!["results"][0]["code"].asText() shouldBe
            "transition_not_allowed"
        post("jobs/bulk", member(firm, "reception"), mapOf("ids" to listOf(first.id), "action" to "start")).status shouldBe 403
        post("jobs/bulk", partner, mapOf("ids" to listOf(first.id), "action" to "assign", "input" to emptyMap<String, Any>()))
            .code shouldBe "validation_failed"
    }
}
