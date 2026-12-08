package bg.taxfiller.work

import io.kotest.matchers.collections.shouldContainExactly
import io.kotest.matchers.shouldBe
import org.junit.jupiter.api.Test

/** Tasks: firm-wide or of a client (or a job's client), moves, access and bulk. */
class TaskTest : WorkTestBase() {
    @Test
    fun `a task of a job takes the job's client, and moves open, in progress, done and back`() {
        val firm = newFirm()
        val accountant = accountant(firm)
        val client = someone()
        val job = newJob(accountant, client)
        var task =
            create("tasks", accountant, mapOf("title" to "Call the example client", "jobId" to job.id, "assigneeId" to accountant.sub))
        task.status shouldBe 201
        task.body!!["data"]["clientId"].asText() shouldBe client
        create("tasks", accountant, mapOf("title" to "Wrong client", "jobId" to job.id, "clientId" to someone())).run {
            status shouldBe 400
            body!!["errors"][0]["code"].asText() shouldBe "not_job_client"
        }
        create("tasks", accountant, mapOf("title" to "Missing job", "jobId" to someone())).body!!["errors"][0]["field"].asText() shouldBe
            "jobId"
        create(
            "tasks",
            accountant,
            mapOf("title" to "Entity alone", "entityId" to someone()),
        ).body!!["errors"][0]["field"].asText() shouldBe
            "clientId"

        task = move("tasks/${task.id}", accountant, task.ifMatch(), "in_progress").also { it.status shouldBe 200 }
        task = move("tasks/${task.id}", accountant, task.ifMatch(), "done").also { it.status shouldBe 200 }
        move("tasks/${task.id}", accountant, task.ifMatch(), "cancelled").code shouldBe "transition_not_allowed"
        task = move("tasks/${task.id}", accountant, task.ifMatch(), "open").also { it.status shouldBe 200 }
        historyMoves("tasks/${task.id}", accountant) shouldContainExactly listOf("open", "done", "in_progress", "-")
        get("tasks?job=${job.id}", accountant).body!!["items"].size() shouldBe 1
        get("tasks?assignee=${accountant.sub}&status=open", accountant).body!!["items"].size() shouldBe 1
        patch("tasks/${task.id}", accountant, task.ifMatch(), mapOf("priority" to "urgent")).body!!["data"]["priority"].asText() shouldBe
            "urgent"
    }

    @Test
    fun `a firm-wide task is seen by the firm only, a restricted client's task by its people only`() {
        val firm = newFirm()
        val partner = partner(firm)
        val internal = create("tasks", partner, mapOf("title" to "Prepare the example fee review", "due" to "2026-12-12"))
        internal.status shouldBe 201
        internal.body!!["data"].has("clientId") shouldBe false
        get("tasks/${internal.id}", accountant(firm)).status shouldBe 200
        get("tasks/${internal.id}", partner(newFirm())).status shouldBe 404
        create("tasks", member(firm, "reception"), mapOf("title" to "Not allowed")).status shouldBe 403

        val restricted = someone()
        val assigned = accountant(firm)
        val task = create("tasks", assigned, mapOf("title" to "Restricted example", "clientId" to restricted))
        restrict(firm, restricted, assigned.sub)
        get("tasks/${task.id}", accountant(firm)).status shouldBe 404
        get("tasks/${task.id}", assigned).status shouldBe 200
    }

    @Test
    fun `bulk assigns and closes tasks`() {
        val firm = newFirm()
        val partner = partner(firm)
        val accountant = accountant(firm)
        val ids = (1..2).map { create("tasks", partner, mapOf("title" to "Example $it")).id }
        post("tasks/bulk", partner, mapOf("ids" to ids, "action" to "assign", "input" to mapOf("assigneeId" to accountant.sub)))
            .body!!["results"]
            .map { it["ok"].asBoolean() } shouldContainExactly listOf(true, true)
        post(
            "tasks/bulk",
            partner,
            mapOf("ids" to ids, "action" to "done"),
        ).body!!["results"].map { it["ok"].asBoolean() } shouldContainExactly
            listOf(true, true)
        get("tasks?assignee=${accountant.sub}&status=done", partner).body!!["items"].size() shouldBe 2
    }
}
