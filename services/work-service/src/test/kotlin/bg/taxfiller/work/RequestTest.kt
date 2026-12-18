package bg.taxfiller.work

import bg.taxfiller.messaging.NotifyContract
import bg.taxfiller.messaging.WorkEvents
import io.kotest.matchers.collections.shouldContainExactly
import io.kotest.matchers.shouldBe
import io.kotest.matchers.string.shouldNotContain
import org.junit.jupiter.api.Test

/** Document requests: the record pattern, items received, reminders, access, events and the job's document count. */
class RequestTest : WorkTestBase() {
    private fun requestBody(
        clientId: String,
        extra: Map<String, Any?> = emptyMap(),
    ): Map<String, Any?> =
        mapOf(
            "title" to "Example monthly documents",
            "clientId" to clientId,
            "channels" to listOf("portal", "email"),
            "items" to listOf(mapOf("title" to "Example statements"), mapOf("title" to "Example invoices")),
        ) + extra

    @Test
    fun `a request is made with item ids, edited with If-Match, retried without a second one, and announced`() {
        val firm = newFirm()
        val assistant = member(firm, "assistant")
        val client = someone()
        val key = someone()
        val created = create("requests", assistant, requestBody(client, mapOf("reminders" to 9)), key)
        created.status shouldBe 201
        created.body!!["status"]["key"].asText() shouldBe "sent"
        created.body!!["data"].has("reminders") shouldBe false
        val items = created.body!!["data"]["items"]
        items.size() shouldBe 2
        items.forEach { it["received"].asBoolean() shouldBe false }
        created.body!!["actions"].map { it["key"].asText() } shouldContainExactly listOf("view", "cancel", "edit", "delete")
        create("requests", assistant, requestBody(client, mapOf("reminders" to 9)), key).id shouldBe created.id
        get("requests?client=$client", assistant).body!!["counts"]["sent"].asInt() shouldBe 1

        val keptId = items[0]["id"].asText()
        val edited =
            patch(
                "requests/${created.id}",
                assistant,
                created.ifMatch(),
                mapOf(
                    "items" to listOf(mapOf("id" to keptId, "title" to "Example statements, renamed"), mapOf("title" to "Example payroll")),
                ),
            )
        edited.status shouldBe 200
        edited.body!!["data"]["items"][0]["id"].asText() shouldBe keptId
        (edited.body!!["data"]["items"][1]["id"].asText() == items[1]["id"].asText()) shouldBe false
        patch("requests/${created.id}", assistant, created.ifMatch(), mapOf("due" to "2026-12-20")).code shouldBe "record_changed"
        patch("requests/${created.id}", assistant, edited.ifMatch(), mapOf("channels" to listOf("fax"))).code shouldBe "validation_failed"
        get("requests/${created.id}/history", assistant).body!!["items"][0]["changes"].map { it.asText() } shouldContainExactly
            listOf("items")
        outboxWhere(WorkEvents.REQUEST_SENT, "requestId", created.id).size shouldBe 1
    }

    @Test
    fun `items arrive one by one until the request is complete, and the job counts them`() {
        val firm = newFirm()
        val accountant = accountant(firm)
        val client = someone()
        val job = newJob(accountant, client)
        create("requests", accountant, requestBody(someone(), mapOf("jobId" to job.id))).body!!["errors"][0]["code"].asText() shouldBe
            "not_job_client"
        var request = create("requests", accountant, requestBody(client, mapOf("jobId" to job.id)))
        get("jobs/${job.id}", accountant).body!!["data"]["documents"]["expected"].asInt() shouldBe 2
        val (first, second) = request.body!!["data"]["items"].map { it["id"].asText() }
        postAt("requests/${request.id}/items/$first/received", accountant, null, null).status shouldBe 428
        postAt("requests/${request.id}/items/${someone()}/received", accountant, request.ifMatch(), null).status shouldBe 404
        request = postAt("requests/${request.id}/items/$first/received", accountant, request.ifMatch(), mapOf("documentId" to someone()))
        request.status shouldBe 200
        request.body!!["status"]["key"].asText() shouldBe "partial"
        request.body!!["data"]["items"][0]["documentId"].isTextual shouldBe true
        postAt("requests/${request.id}/items/$first/received", accountant, request.ifMatch(), null).version shouldBe request.version
        request = postAt("requests/${request.id}/items/$second/received", accountant, request.ifMatch(), null)
        request.body!!["status"]["key"].asText() shouldBe "complete"
        request.body!!["actions"].map { it["key"].asText() } shouldContainExactly listOf("edit", "delete")
        get("jobs/${job.id}", accountant).body!!["data"]["documents"]["received"].asInt() shouldBe 2
        patch("requests/${request.id}", accountant, request.ifMatch(), mapOf("items" to listOf(mapOf("title" to "More"))))
            .body!!["errors"][0]["code"]
            .asText() shouldBe "closed"
        postAt("requests/${request.id}/remind", accountant, null, null).code shouldBe "transition_not_allowed"
        historyMoves("requests/${request.id}", accountant) shouldContainExactly listOf("complete", "partial", "-")
        outboxWhere(WorkEvents.REQUEST_COMPLETED, "requestId", request.id).size shouldBe 1
        delete("jobs/${job.id}", accountant, get("jobs/${job.id}", accountant).ifMatch()).body!!["reason"].asText() shouldBe "has_requests"
    }

    @Test
    fun `a reminder counts and asks for a notification to the client's portal contacts, ids only`() {
        val firm = newFirm()
        val accountant = accountant(firm)
        val client = someone()
        val uploader = contact(firm, client, listOf("upload"))
        contact(firm, client, listOf("approve"))
        val request = create("requests", accountant, requestBody(client))
        postAt("requests/${request.id}/remind", accountant, null, null).status shouldBe 202
        val after = get("requests/${request.id}", accountant)
        after.body!!["data"]["reminders"].asInt() shouldBe 1
        after.version shouldBe 2
        val notify =
            outboxWhere(NotifyContract.REQUESTED, "eventKey", "work.request.reminder").filter {
                it["refs"]["requestId"].asText() ==
                    request.id
            }
        notify.size shouldBe 1
        notify[0]["recipientIds"].map { it.asText() } shouldContainExactly listOf(uploader.sub)
        notify[0].toString() shouldNotContain "Example"

        var moved = move("requests/${request.id}", accountant, after.ifMatch(), "cancelled").also { it.status shouldBe 200 }
        moved = move("requests/${request.id}", accountant, moved.ifMatch(), "sent").also { it.status shouldBe 200 }
        moved.body!!["status"]["key"].asText() shouldBe "sent"
        outboxWhere(WorkEvents.REQUEST_SENT, "requestId", request.id).size shouldBe 2
        move("requests/${request.id}", accountant, moved.ifMatch(), "complete").code shouldBe "transition_not_allowed"
    }

    @Test
    fun `another firm's and a restricted client's requests are 404, and reception may read but not write`() {
        val firm = newFirm()
        val partner = partner(firm)
        val request = create("requests", partner, requestBody(someone()))
        get("requests/${request.id}", partner(newFirm())).status shouldBe 404
        postAt("requests/${request.id}/remind", partner(newFirm()), null, null).status shouldBe 404
        val reception = member(firm, "reception")
        get("requests/${request.id}", reception).status shouldBe 200
        create("requests", reception, requestBody(someone())).status shouldBe 403
        postAt("requests/${request.id}/remind", reception, null, null).status shouldBe 403

        val restricted = someone()
        val assigned = accountant(firm)
        val hidden = create("requests", assigned, requestBody(restricted))
        restrict(firm, restricted, assigned.sub)
        get("requests/${hidden.id}", accountant(firm)).status shouldBe 404
        get("requests/${hidden.id}", assigned).status shouldBe 200
        create("requests", accountant(firm), requestBody(restricted)).body!!["errors"][0]["field"].asText() shouldBe "clientId"
        delete("requests/${hidden.id}", assigned, hidden.ifMatch()).status shouldBe 204
    }

    @Test
    fun `with firm document_requests off the job is left alone and the portal list is 404`() {
        val firm = newFirm()
        val accountant = accountant(firm)
        val client = someone()
        val job = newJob(accountant, client)
        val started = move("jobs/${job.id}", accountant, job.ifMatch(), "in_progress")
        started.status shouldBe 200
        create("requests", accountant, requestBody(client, mapOf("jobId" to job.id))).status shouldBe 201
        get("jobs/${job.id}", accountant).body!!["status"]["key"].asText() shouldBe "in_progress"
        get("portal/requests", contact(firm, client, listOf("upload"))).status shouldBe 404
    }
}
