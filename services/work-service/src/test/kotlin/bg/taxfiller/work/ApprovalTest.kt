package bg.taxfiller.work

import bg.taxfiller.messaging.WorkEvents
import io.kotest.matchers.collections.shouldContain
import io.kotest.matchers.collections.shouldContainExactly
import io.kotest.matchers.collections.shouldNotContain
import io.kotest.matchers.shouldBe
import io.kotest.matchers.string.shouldNotContain
import org.junit.jupiter.api.Test

/** Client approvals: opened by a job's `request-approval` or by hand, answered by a portal contact, moving the job. */
class ApprovalTest : WorkTestBase() {
    /** A job of [client] in review, prepared by [preparer] and reviewed by [reviewer]. */
    private fun jobInReview(
        preparer: Member,
        reviewer: Member,
        client: String,
        entity: String = someone(),
    ): Answer {
        var job = newJob(preparer, client, mapOf("entityId" to entity, "preparerId" to preparer.sub, "reviewerId" to reviewer.sub))
        job = move("jobs/${job.id}", preparer, job.ifMatch(), "in_progress")
        return move("jobs/${job.id}", preparer, job.ifMatch(), "review").also { it.status shouldBe 200 }
    }

    private fun approvalOf(
        job: Answer,
        who: Member,
    ): Answer {
        val items = get("approvals?job=${job.id}", who).body!!["items"]
        items.size() shouldBe 1
        return get("approvals/${items[0]["id"].asText()}", who)
    }

    @Test
    fun `request-approval opens an approval, and the client's approval moves the job to ready to file`() {
        val firm = newFirm()
        val preparer = accountant(firm)
        val reviewer = accountant(firm)
        val client = someone()
        val entity = someone()
        var job = jobInReview(preparer, reviewer, client, entity)
        job = move("jobs/${job.id}", reviewer, job.ifMatch(), "client_approval").also { it.status shouldBe 200 }
        val approval = approvalOf(job, preparer)
        approval.body!!["status"]["key"].asText() shouldBe "sent"
        approval.body!!["data"]["entityId"].asText() shouldBe entity
        approval.body!!["data"]["clientId"].asText() shouldBe client
        outboxWhere(WorkEvents.APPROVAL_REQUESTED, "approvalId", approval.id).single()["jobId"].asText() shouldBe job.id

        val other = contact(firm, someone(), listOf("approve"))
        postAt("approvals/${approval.id}/answer", other, approval.ifMatch(), mapOf("answer" to "approve")).status shouldBe 404
        val elsewhere = contact(firm, client, listOf("approve"), listOf(someone()))
        postAt("approvals/${approval.id}/answer", elsewhere, approval.ifMatch(), mapOf("answer" to "approve")).status shouldBe 404
        val uploader = contact(firm, client, listOf("upload"))
        postAt("approvals/${approval.id}/answer", uploader, approval.ifMatch(), mapOf("answer" to "approve")).status shouldBe 403
        postAt("approvals/${approval.id}/answer", reviewer, approval.ifMatch(), mapOf("answer" to "approve")).status shouldBe 403

        val signer = contact(firm, client, listOf("approve"), listOf(entity))
        postAt("approvals/${approval.id}/answer", signer, null, mapOf("answer" to "approve")).status shouldBe 428
        val answered = postAt("approvals/${approval.id}/answer", signer, approval.ifMatch(), mapOf("answer" to "approve"))
        answered.status shouldBe 200
        answered.body!!["status"]["key"].asText() shouldBe "approved"
        answered.body!!["data"]["answeredAt"].isTextual shouldBe true
        postAt("approvals/${approval.id}/answer", signer, answered.ifMatch(), mapOf("answer" to "approve")).code shouldBe
            "transition_not_allowed"

        val moved = get("jobs/${job.id}", preparer)
        moved.body!!["status"]["key"].asText() shouldBe "ready_to_file"
        get("jobs/${job.id}/history", preparer).body!!["items"][0]["actorId"].asText() shouldBe signer.sub
        get("approvals/${approval.id}/history", preparer).body!!["items"][0]["actorId"].asText() shouldBe signer.sub
        outboxWhere(WorkEvents.APPROVAL_ANSWERED, "approvalId", approval.id).single()["answer"].asText() shouldBe "approved"
        outboxWhere(WorkEvents.JOB_STATUS_CHANGED, "jobId", job.id).last()["to"].asText() shouldBe "ready_to_file"
        delete("approvals/${approval.id}", preparer, answered.ifMatch()).body!!["reason"].asText() shouldBe "approved"
        delete("jobs/${job.id}", preparer, moved.ifMatch()).body!!["reason"].asText() shouldBe "has_approvals"
    }

    @Test
    fun `only the reviewer asks the client to approve, by the move or by hand`() {
        val firm = newFirm()
        val preparer = accountant(firm)
        val reviewer = accountant(firm)
        val client = someone()
        val job = jobInReview(preparer, reviewer, client)
        val byHand = mapOf("jobId" to job.id, "clientId" to client, "title" to "Example approval")

        job.body!!["actions"].map { it["key"].asText() } shouldNotContain "request-approval"
        move("jobs/${job.id}", preparer, job.ifMatch(), "client_approval").run {
            status shouldBe 403
            code shouldBe "reviewer_must_differ"
        }
        create("approvals", preparer, byHand).run {
            status shouldBe 403
            code shouldBe "reviewer_must_differ"
        }
        val assistant = member(firm, "assistant")
        move("jobs/${job.id}", assistant, job.ifMatch(), "client_approval").code shouldBe "permission_missing"
        create("approvals", assistant, byHand).code shouldBe "permission_missing"
        get("approvals?job=${job.id}", preparer).body!!["items"].size() shouldBe 0
        val untouched = get("jobs/${job.id}", reviewer)
        untouched.body!!["status"]["key"].asText() shouldBe "review"

        untouched.body!!["actions"].map { it["key"].asText() } shouldContain "request-approval"
        move("jobs/${job.id}", reviewer, untouched.ifMatch(), "client_approval").status shouldBe 200
    }

    @Test
    fun `a question keeps the job waiting, and the firm asks again`() {
        val firm = newFirm()
        val preparer = accountant(firm)
        val reviewer = accountant(firm)
        val client = someone()
        var job = jobInReview(preparer, reviewer, client)
        job = move("jobs/${job.id}", reviewer, job.ifMatch(), "client_approval")
        var approval = approvalOf(job, preparer)
        val signer = contact(firm, client, listOf("approve"))
        postAt("approvals/${approval.id}/answer", signer, approval.ifMatch(), mapOf("answer" to "question")).run {
            status shouldBe 400
            body!!["errors"][0]["field"].asText() shouldBe "input.question"
        }
        approval =
            postAt(
                "approvals/${approval.id}/answer",
                signer,
                approval.ifMatch(),
                mapOf(
                    "answer" to "question",
                    "question" to "Example question?",
                ),
            )
        approval.body!!["status"]["key"].asText() shouldBe "query"
        approval.body!!["data"]["question"].asText() shouldBe "Example question?"
        get("jobs/${job.id}", preparer).body!!["status"]["key"].asText() shouldBe "client_approval"
        get("approvals/${approval.id}/history", preparer).body!!["items"].forEach { it.toString() shouldNotContain "Example question" }
        outboxWhere(WorkEvents.APPROVAL_ANSWERED, "approvalId", approval.id).single().run {
            this["answer"].asText() shouldBe "query"
            toString() shouldNotContain "Example question"
        }
        approval.body!!["actions"].size() shouldBe 0
        val seen = get("approvals/${approval.id}", preparer)
        seen.body!!["actions"].map { it["key"].asText() } shouldContainExactly listOf("resend", "edit", "delete")
        approval = move("approvals/${approval.id}", preparer, seen.ifMatch(), "sent").also { it.status shouldBe 200 }
        outboxWhere(WorkEvents.APPROVAL_REQUESTED, "approvalId", approval.id).size shouldBe 2
        historyMoves("approvals/${approval.id}", preparer) shouldContainExactly listOf("sent", "query", "-")
    }

    @Test
    fun `an approval made by hand moves its job to client approval, once, and only from review`() {
        val firm = newFirm()
        val preparer = accountant(firm)
        val reviewer = accountant(firm)
        val client = someone()
        val waiting = newJob(preparer, client)
        val body = mapOf("jobId" to waiting.id, "clientId" to client, "title" to "Example approval")
        create("approvals", preparer, body).body!!["errors"][0]["code"].asText() shouldBe "not_in_review"
        val job = jobInReview(preparer, reviewer, client)
        create("approvals", preparer, body + ("jobId" to job.id) + ("clientId" to someone())).body!!["errors"][0]["code"].asText() shouldBe
            "not_job_client"
        create("approvals", member(firm, "reception"), body + ("jobId" to job.id)).status shouldBe 403
        val key = someone()
        val approval = create("approvals", reviewer, body + ("jobId" to job.id), key)
        approval.status shouldBe 201
        create("approvals", reviewer, body + ("jobId" to job.id), key).id shouldBe approval.id
        get("jobs/${job.id}", preparer).body!!["status"]["key"].asText() shouldBe "client_approval"
        get("approvals?job=${job.id}", preparer).body!!["items"].size() shouldBe 1
        create("approvals", preparer, body + ("jobId" to job.id)).code shouldBe "duplicate"
        patch(
            "approvals/${approval.id}",
            preparer,
            approval.ifMatch(),
            mapOf("jobId" to waiting.id),
        ).body!!["errors"][0]["code"].asText() shouldBe
            "immutable"
        patch("approvals/${approval.id}", preparer, "\"9\"", mapOf("title" to "Other")).code shouldBe "record_changed"
        get("approvals/${approval.id}", partner(newFirm())).status shouldBe 404

        val restricted = someone()
        val assigned = accountant(firm)
        val hiddenJob = jobInReview(assigned, reviewer, restricted)
        val hidden = create("approvals", reviewer, body + ("jobId" to hiddenJob.id) + ("clientId" to restricted))
        restrict(firm, restricted, assigned.sub, reviewer.sub)
        get("approvals/${hidden.id}", accountant(firm)).status shouldBe 404
        get("approvals/${hidden.id}", assigned).status shouldBe 200
        delete("approvals/${hidden.id}", assigned, hidden.ifMatch()).status shouldBe 204
    }
}
