package bg.taxfiller.work

import io.kotest.matchers.shouldBe
import org.junit.jupiter.api.Test

/** The templates library: versions, archive, rendering, and use on a job (tasks, checklist, document request). */
class TemplateTest : WorkTestBase() {
    private fun message(
        name: String = "Reminder",
        body: String = "Hello {client.name}, {job.title} for {job.period} is due {deadline}.",
    ) = mapOf("kind" to "message", "name" to name, "content" to mapOf("subject" to "About {job.title}", "body" to body))

    private fun taskList(name: String = "Return tasks") =
        mapOf(
            "kind" to "task_list",
            "name" to name,
            "content" to
                mapOf(
                    "items" to
                        listOf(
                            mapOf("text" to "Collect documents for {job.period}", "dueInDays" to -10),
                            mapOf("text" to "File it", "dueInDays" to 0, "priority" to "urgent"),
                        ),
                ),
        )

    @Test
    fun `an edit adds a version, the old one stays, a stale edit is refused`() {
        val firm = newFirm()
        val partner = partner(firm)
        val made = post("templates", partner, message())
        made.status shouldBe 201
        made.etag shouldBe "\"1\""
        made.body!!["fields"].map { it.asText() } shouldBe listOf("job.title", "client.name", "job.period", "deadline")

        val edit = mapOf("name" to "Reminder", "content" to mapOf("subject" to "S", "body" to "New {client.name}"))
        put("templates/${made.id}", partner, null, edit).status shouldBe 428
        val v2 = put("templates/${made.id}", partner, "\"1\"", edit)
        v2.status shouldBe 200
        v2.version shouldBe 2
        v2.etag shouldBe "\"2\""
    }

    @Test
    fun `placeholders are checked at save, names are unique, only managers write and everyone reads`() {
        val firm = newFirm()
        val partner = partner(firm)
        val bad = post("templates", partner, message(body = "Dear {client.nme}"))
        bad.status shouldBe 400
        bad.code shouldBe "validation_failed"
        bad.body!!["errors"][0]["field"].asText() shouldBe "content.body"
        bad.body!!["errors"][0]["code"].asText() shouldBe "unknown_field"
        post("templates", partner, message()).status shouldBe 201
        post("templates", partner, message().plus("name" to "REMINDER")).status shouldBe 400
        post("templates", accountant(firm), message("Other")).status shouldBe 403
        get("templates", accountant(firm)).body!!["items"].size() shouldBe 1
        get("templates/${someone()}", partner).status shouldBe 404
    }

    @Test
    fun `an old version is kept and a job keeps the version it was made from`() {
        val firm = newFirm()
        val partner = partner(firm)
        val job = newJob(partner, extra = mapOf("due" to "2027-04-30"))
        val list = post("templates", partner, taskList())
        val first = post("jobs/${job.id}/templates/${list.id}/apply", partner, mapOf<String, Any>())
        first.status shouldBe 201
        first.body!!["version"].asInt() shouldBe 1
        first.body!!["taskIds"].size() shouldBe 2

        val edit = mapOf("name" to "Return tasks", "content" to mapOf("items" to listOf(mapOf("text" to "Only one"))))
        put("templates/${list.id}", partner, "\"1\"", edit).version shouldBe 2
        val second = post("jobs/${job.id}/templates/${list.id}/apply", partner, mapOf("version" to 1))
        second.body!!["version"].asInt() shouldBe 1
        val third = post("jobs/${job.id}/templates/${list.id}/apply", partner, mapOf<String, Any>())
        third.body!!["version"].asInt() shouldBe 2

        val uses = get("templates/uses?target=${job.id}", partner).body!!["items"]
        uses.map { it["version"].asInt() } shouldBe listOf(1, 1, 2)
        val detail = get("templates/${list.id}", partner)
        detail.body!!["versions"].map { it["version"].asInt() } shouldBe listOf(2, 1)
        get("templates/${list.id}/versions/1", partner).body!!["content"]["items"].size() shouldBe 2
        get("templates/${list.id}/versions/9", partner).status shouldBe 404
    }

    @Test
    fun `a task list makes the job's tasks with fields filled and due dates from the job's due date`() {
        val firm = newFirm()
        val accountant = accountant(firm)
        val job = newJob(accountant, extra = mapOf("due" to "2027-04-30", "period" to "2026"))
        val list = post("templates", partner(firm), taskList())
        val applied = post("jobs/${job.id}/templates/${list.id}/apply", accountant, mapOf<String, Any>())
        applied.status shouldBe 201
        val tasks = applied.body!!["taskIds"].map { get("tasks/${it.asText()}", accountant).body!!["data"] }
        tasks.map { it["title"].asText() } shouldBe listOf("Collect documents for 2026", "File it")
        tasks.map { it["due"].asText() } shouldBe listOf("2027-04-20", "2027-04-30")
        tasks[1]["priority"].asText() shouldBe "urgent"
        tasks.forEach {
            it["jobId"].asText() shouldBe job.id
            it["source"].asText() shouldBe "template"
            it["templateKey"].asText() shouldBe "${list.id}@1"
        }
        get("tasks?job=${job.id}", accountant).body!!["items"].size() shouldBe 2
    }

    @Test
    fun `a checklist template adds steps once, a request list asks the job's client for documents`() {
        val firm = newFirm()
        val partner = partner(firm)
        val client = someone()
        val job = newJob(partner, client)
        val checklist =
            post(
                "templates",
                partner,
                mapOf(
                    "kind" to "checklist",
                    "name" to "Before filing",
                    "content" to mapOf("items" to listOf(mapOf("text" to "Check {job.period}"), mapOf("text" to "Second look"))),
                ),
            )
        val first = post("jobs/${job.id}/templates/${checklist.id}/apply", partner, mapOf<String, Any>())
        first.body!!["stepsAdded"].asInt() shouldBe 2
        post("jobs/${job.id}/templates/${checklist.id}/apply", partner, mapOf<String, Any>()).body!!["stepsAdded"].asInt() shouldBe 0
        get("checklists/${job.id}", partner).body!!["items"].map { it["text"].asText() } shouldBe listOf("Check 2026-11", "Second look")

        val requests =
            post(
                "templates",
                partner,
                mapOf(
                    "kind" to "request_list",
                    "name" to "Docs",
                    "content" to
                        mapOf(
                            "title" to "Documents for {job.title}",
                            "dueInDays" to 14,
                            "items" to listOf(mapOf("text" to "Payslips"), mapOf("text" to "Bank statements")),
                        ),
                ),
            )
        val made = post("jobs/${job.id}/templates/${requests.id}/apply", partner, mapOf<String, Any>())
        made.status shouldBe 201
        val request = get("requests/${made.body!!["requestId"].asText()}", partner).body!!["data"]
        request["title"].asText() shouldBe "Documents for VAT return example"
        request["clientId"].asText() shouldBe client
        request["jobId"].asText() shouldBe job.id
        request["items"].map { it["title"].asText() } shouldBe listOf("Payslips", "Bank statements")
        get("templates/uses?target=${made.body!!["requestId"].asText()}", partner).body!!["items"][0]["targetType"].asText() shouldBe
            "request"
    }

    @Test
    fun `a message is filled and escaped for e-mail with the job and the names the caller gives, never applied`() {
        val firm = newFirm()
        val partner = partner(firm)
        val job = newJob(partner, extra = mapOf("due" to "2027-04-30"))
        val template = post("templates", partner, message())
        val context = mapOf("client.name" to "<i>Ana</i> & Co", "deadline" to "forged", "job.title" to "forged")
        val out = post("jobs/${job.id}/templates/${template.id}/render", partner, mapOf("context" to context))
        out.status shouldBe 200
        out.body!!["subject"].asText() shouldBe "About VAT return example"
        out.body!!["body"].asText() shouldBe "Hello <i>Ana</i> & Co, VAT return example for 2026-11 is due 2027-04-30."
        out.body!!["bodyHtml"].asText() shouldBe "Hello &lt;i&gt;Ana&lt;/i&gt; &amp; Co, VAT return example for 2026-11 is due 2027-04-30."
        out.body!!["missing"].size() shouldBe 0
        val bare = post("templates/${template.id}/render", partner, mapOf<String, Any>())
        bare.body!!["missing"].map { it.asText() } shouldBe listOf("job.title", "client.name", "job.period", "deadline")
        post("jobs/${job.id}/templates/${template.id}/apply", partner, mapOf<String, Any>()).status shouldBe 400
    }

    @Test
    fun `the live preview fills a draft and names unknown fields without storing anything`() {
        val partner = partner(newFirm())
        val draft =
            mapOf(
                "kind" to "message",
                "content" to mapOf("subject" to "Hi {client.name}", "body" to "Ref {client.nme} {job.period}"),
                "context" to mapOf("client.name" to "Ana"),
            )
        val out = post("templates/preview", partner, draft)
        out.status shouldBe 200
        out.body!!["subject"].asText() shouldBe "Hi Ana"
        out.body!!["unknown"].map { it.asText() } shouldBe listOf("client.nme")
        out.body!!["missing"].map { it.asText() } shouldBe listOf("client.nme", "job.period")
        get("templates", partner).body!!["items"].size() shouldBe 0
    }

    @Test
    fun `an archived template is kept but not applied, restoring needs a free name, a filed job takes nothing`() {
        val firm = newFirm()
        val partner = partner(firm)
        val job = newJob(partner)
        val list = post("templates", partner, taskList())
        post("templates/${list.id}/archive", partner, mapOf<String, Any>()).body!!["status"].asText() shouldBe "archived"
        post("jobs/${job.id}/templates/${list.id}/apply", partner, mapOf<String, Any>()).code shouldBe "archived"
        put(
            "templates/${list.id}",
            partner,
            "\"1\"",
            mapOf("name" to "x", "content" to mapOf("items" to listOf(mapOf("text" to "a")))),
        ).code shouldBe
            "archived"
        get("templates?status=archived", partner).body!!["items"].size() shouldBe 1
        get("templates?status=active", partner).body!!["items"].size() shouldBe 0
        val again = post("templates", partner, taskList())
        again.status shouldBe 201
        post("templates/${list.id}/restore", partner, mapOf<String, Any>()).code shouldBe "duplicate"
        post("templates/${again.id}/archive", partner, mapOf<String, Any>())
        post("templates/${list.id}/restore", partner, mapOf<String, Any>()).body!!["status"].asText() shouldBe "active"

        val reviewer = accountant(firm)
        var filed = newJob(partner, extra = mapOf("preparerId" to partner.sub))
        filed = move("jobs/${filed.id}", partner, filed.ifMatch(), "in_progress")
        filed = move("jobs/${filed.id}", partner, filed.ifMatch(), "review", mapOf("reviewerId" to reviewer.sub))
        filed = move("jobs/${filed.id}", reviewer, filed.ifMatch(), "ready_to_file")
        move(
            "jobs/${filed.id}",
            reviewer,
            filed.ifMatch(),
            "filed",
            mapOf("nraNumber" to "N-3", "filedAt" to "2026-12-10T10:00:00+02:00"),
        ).status shouldBe
            200
        post("jobs/${filed.id}/templates/${list.id}/apply", partner, mapOf<String, Any>()).code shouldBe "record_locked"
    }

    @Test
    fun `the standard Bulgarian templates are added once and never overwrite the firm's own`() {
        val partner = partner(newFirm())
        post(
            "templates",
            partner,
            mapOf(
                "kind" to "checklist",
                "name" to "Проверка преди подаване",
                "content" to mapOf("items" to listOf(mapOf("text" to "Own step"))),
            ),
        )
        val seeded = post("templates/seed", partner, mapOf<String, Any>())
        seeded.status shouldBe 201
        seeded.body!!["items"].size() shouldBe 5
        post("templates/seed", partner, mapOf<String, Any>()).body!!["items"].size() shouldBe 0
        get("templates", partner).body!!["items"].size() shouldBe 6
        get("templates?kind=message", partner).body!!["items"].size() shouldBe 2
    }

    @Test
    fun `templates belong to the firm, a hidden job is 404 and a reader cannot use them on a job`() {
        val firm = newFirm()
        val partner = partner(firm)
        val client = someone()
        val member = member(firm, "accountant")
        val list = post("templates", partner, taskList())
        get("templates/${list.id}", partner(newFirm())).status shouldBe 404
        get("templates", partner(newFirm())).body!!["items"].size() shouldBe 0
        post("templates/${list.id}/archive", member, mapOf<String, Any>()).status shouldBe 403
        val job = newJob(partner, client)
        post("jobs/${job.id}/templates/${list.id}/apply", member(firm, "reception"), mapOf<String, Any>()).status shouldBe 403
        restrict(firm, client, partner.sub)
        post("jobs/${job.id}/templates/${list.id}/apply", member, mapOf<String, Any>()).status shouldBe 404
    }
}
