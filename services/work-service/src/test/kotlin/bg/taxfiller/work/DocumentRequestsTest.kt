package bg.taxfiller.work

import bg.taxfiller.messaging.DocumentEvents
import bg.taxfiller.messaging.DocumentReceived
import bg.taxfiller.messaging.Event
import bg.taxfiller.records.AbsenceCover
import bg.taxfiller.work.event.WorkCommandListener
import bg.taxfiller.work.model.Caller
import bg.taxfiller.work.service.ReminderCadence
import bg.taxfiller.work.service.RequestItemService
import bg.taxfiller.work.service.RequestReminderService
import io.kotest.matchers.collections.shouldContainExactly
import io.kotest.matchers.collections.shouldContainExactlyInAnyOrder
import io.kotest.matchers.collections.shouldNotContain
import io.kotest.matchers.shouldBe
import io.kotest.matchers.string.shouldNotContain
import org.junit.jupiter.api.Test
import org.springframework.beans.factory.annotation.Autowired
import org.springframework.boot.test.autoconfigure.web.servlet.AutoConfigureMockMvc
import org.springframework.boot.test.context.SpringBootTest
import org.springframework.context.annotation.Import
import java.time.LocalDate
import java.util.UUID
import java.util.concurrent.CompletableFuture

/** Document requests per job (AF09, `firm.document_requests` on): lines, the job's waiting status, scheduled reminders, the portal list. */
@SpringBootTest(properties = [CONSUMERS_OFF, RELAY_OFF, "taxfiller.work.flags.enabled=firm.work,firm.document_requests", SWEEP_OFF])
@AutoConfigureMockMvc
@Import(TestBeans::class)
class DocumentRequestsTest : WorkTestBase() {
    @Autowired lateinit var documents: WorkCommandListener

    @Autowired lateinit var reminders: RequestReminderService

    @Autowired lateinit var items: RequestItemService

    private fun lines(vararg extra: Map<String, Any?>): List<Map<String, Any?>> =
        listOf(
            mapOf("title" to "Bank statements, November", "kind" to "bank_statements", "period" to "2026-11", "note" to "All accounts"),
            mapOf("title" to "Sales invoices", "kind" to "sales_invoices", "period" to "2026-11"),
        ) + extra

    private fun requestFor(
        who: Member,
        client: String,
        job: String?,
        items: List<Map<String, Any?>> = lines(),
    ): Answer =
        create(
            "requests",
            who,
            mapOf("title" to "November documents", "clientId" to client, "channels" to listOf("portal"), "items" to items) +
                (job?.let { mapOf("jobId" to it) } ?: emptyMap()),
        ).also { it.status shouldBe 201 }

    private fun itemIds(request: Answer) = request.body!!["data"]["items"].map { it["id"].asText() }

    private fun arrive(
        firm: String,
        client: String,
        item: String,
    ) {
        val id = UUID.randomUUID()
        val event =
            DocumentReceived(
                id,
                TEST_NOW,
                UUID.fromString(firm),
                someone(),
                UUID.randomUUID(),
                UUID.fromString(item),
                UUID.fromString(client),
            )
        documents.onDocumentReceived(Event(DocumentEvents.RECEIVED, json.writeValueAsBytes(event), id.toString(), 1))
    }

    private fun status(
        path: String,
        who: Member,
    ) = get(path, who).body!!["status"]["key"].asText()

    private fun startedJob(
        who: Member,
        client: String,
    ): Answer {
        val job = newJob(who, client)
        return move("jobs/${job.id}", who, job.ifMatch(), "in_progress").also { it.status shouldBe 200 }
    }

    private fun sentOn(
        firm: String,
        id: String,
        day: LocalDate,
    ) = inFirm(firm) {
        jdbc
            .sql("update doc_request set data = jsonb_set(data, '{sentOn}', to_jsonb(cast(? as text))) where id = ?")
            .params(day.toString(), UUID.fromString(id))
            .update()
    }

    private fun remindedFor(request: String) =
        outboxWhere("notify.requested", "eventKey", "work.request.reminder").filter { it["refs"]["requestId"].asText() == request }

    private val today = AbsenceCover.dayOf(TEST_NOW)

    @Test
    fun `lines keep their kind, period, note and required, and a request needs a required line`() {
        val firm = newFirm()
        val who = accountant(firm)
        val request = requestFor(who, someone(), null, lines(mapOf("title" to "Fuel receipts", "required" to false)))
        val data = request.body!!["data"]
        data["items"][0]["kind"].asText() shouldBe "bank_statements"
        data["items"][0]["period"].asText() shouldBe "2026-11"
        data["items"][0]["note"].asText() shouldBe "All accounts"
        data["items"][2]["required"].asBoolean() shouldBe false
        data["sentOn"].asText() shouldBe today.toString()
        create("requests", who, mapOf("clientId" to someone(), "items" to listOf(mapOf("title" to "x", "kind" to "photos"))))
            .code shouldBe "validation_failed"
        create("requests", who, mapOf("clientId" to someone(), "items" to listOf(mapOf("title" to "x", "required" to false))))
            .body!!["errors"][0]["code"]
            .asText() shouldBe "no_required_line"

        val client = request.body!!["data"]["clientId"].asText()
        val ids = itemIds(request)
        arrive(firm, client, ids[0])
        status("requests/${request.id}", who) shouldBe "partial"
        arrive(firm, client, ids[1])
        status("requests/${request.id}", who) shouldBe "complete"
        get("requests/${request.id}", who).body!!["data"]["items"][2]["received"].asBoolean() shouldBe false
    }

    @Test
    fun `the job waits when the request goes out and starts when the last required line has a file`() {
        val firm = newFirm()
        val who = accountant(firm)
        val client = someone()
        val job = startedJob(who, client)
        val request = requestFor(who, client, job.id)
        status("jobs/${job.id}", who) shouldBe "waiting"
        val ids = itemIds(request)
        arrive(firm, client, ids[0])
        status("jobs/${job.id}", who) shouldBe "waiting"
        arrive(firm, client, ids[1])
        status("jobs/${job.id}", who) shouldBe "in_progress"
        historyMoves("jobs/${job.id}", who).filter { it != "-" }.take(3) shouldContainExactly
            listOf("in_progress", "waiting", "in_progress")
        get("jobs/${job.id}/history", who).body!!["items"].filter { it.path("to").isTextual }.take(2).forEach {
            it["actorId"].asText() shouldBe "system"
        }
        // a redelivery changes nothing
        arrive(firm, client, ids[1])
        status("jobs/${job.id}", who) shouldBe "in_progress"
    }

    @Test
    fun `a job with two requests starts only when both are complete, and a cancelled one does not hold it`() {
        val firm = newFirm()
        val who = accountant(firm)
        val client = someone()
        val job = startedJob(who, client)
        val first = requestFor(who, client, job.id)
        val second = requestFor(who, client, job.id, listOf(mapOf("title" to "Payroll", "kind" to "payroll")))
        val third = requestFor(who, client, job.id, listOf(mapOf("title" to "Contracts")))
        move("requests/${third.id}", who, third.ifMatch(), "cancelled").status shouldBe 200
        itemIds(first).forEach { arrive(firm, client, it) }
        status("jobs/${job.id}", who) shouldBe "waiting"
        arrive(firm, client, itemIds(second)[0])
        status("jobs/${job.id}", who) shouldBe "in_progress"
    }

    @Test
    fun `scheduled reminders follow the cadence once a day per client, then stop when complete or cancelled`() {
        val firm = newFirm()
        val who = accountant(firm)
        val client = someone()
        val uploader = contact(firm, client, listOf("upload"))
        val first = requestFor(who, client, null)
        val second = requestFor(who, client, null)
        reminders.sweep() shouldBe 0
        sentOn(firm, first.id, today.minusDays(3))
        sentOn(firm, second.id, today.minusDays(3))
        reminders.sweep() shouldBe 1
        remindedFor(first.id).size shouldBe 1
        remindedFor(first.id)[0]["recipientIds"].map { it.asText() } shouldContainExactly listOf(uploader.sub)
        remindedFor(first.id)[0]["recipientAudience"].asText() shouldBe "contact"
        remindedFor(first.id)[0].toString() shouldNotContain "November"
        remindedFor(second.id).size shouldBe 0
        reminders.sweep() shouldBe 0
        val sent = get("requests/${first.id}", who).body!!["data"]
        sent["autoReminders"].asInt() shouldBe 1
        sent["reminders"]?.asInt() shouldBe null
        sent["lastReminderOn"].asText() shouldBe today.toString()

        // the next one is due on day 7: not before
        sentOn(firm, first.id, today.minusDays(6))
        inFirm(
            firm,
        ) { jdbc.sql("update doc_request set data = data - 'lastReminderOn' where id = ?").params(UUID.fromString(first.id)).update() }
        reminders.sweep() shouldBe 1
        remindedFor(second.id).size shouldBe 1

        // complete and cancelled requests are left alone
        itemIds(first).forEach { arrive(firm, client, it) }
        move("requests/${second.id}", who, get("requests/${second.id}", who).ifMatch(), "cancelled").status shouldBe 200
        inFirm(firm) { jdbc.sql("update doc_request set data = data - 'lastReminderOn'").update() }
        reminders.sweep() shouldBe 0
    }

    @Test
    fun `two replicas that find the same request due remind once`() {
        val firm = newFirm()
        val who = accountant(firm)
        val client = someone()
        contact(firm, client, listOf("upload"))
        val request = requestFor(who, client, null)
        sentOn(firm, request.id, today.minusDays(3))
        // both sweeps read the request before either reminded: each calls this once
        val sent =
            (1..2)
                .map { CompletableFuture.supplyAsync { remindScheduled(firm, request.id) } }
                .map { it.join() }
        sent shouldContainExactlyInAnyOrder listOf(true, false)
        remindedFor(request.id).size shouldBe 1
        get("requests/${request.id}", who).body!!["data"]["autoReminders"].asInt() shouldBe 1
    }

    private fun remindScheduled(
        firm: String,
        request: String,
    ): Boolean = items.remind(Caller.system(UUID.fromString(firm)), UUID.fromString(request), scheduled = true)

    @Test
    fun `a nudge by hand counts for the day and the cadence only moves with scheduled reminders`() {
        val firm = newFirm()
        val who = accountant(firm)
        val client = someone()
        contact(firm, client, listOf("upload"))
        val request = requestFor(who, client, null)
        sentOn(firm, request.id, today.minusDays(4))
        postAt("requests/${request.id}/remind", who, null, null).status shouldBe 202
        reminders.sweep() shouldBe 0
        val data = get("requests/${request.id}", who).body!!["data"]
        data["reminders"].asInt() shouldBe 1
        data["autoReminders"]?.asInt() shouldBe null
        ReminderCadence().offset(0) shouldBe 3
        ReminderCadence().offset(1) shouldBe 7
        ReminderCadence().offset(2) shouldBe 14
        ReminderCadence().offset(3) shouldBe 21
    }

    @Test
    fun `a reopened request starts its reminders again`() {
        val firm = newFirm()
        val who = accountant(firm)
        val client = someone()
        contact(firm, client, listOf("upload"))
        val request = requestFor(who, client, null)
        sentOn(firm, request.id, today.minusDays(10))
        reminders.sweep() shouldBe 1
        var moved = move("requests/${request.id}", who, get("requests/${request.id}", who).ifMatch(), "cancelled")
        moved = move("requests/${request.id}", who, moved.ifMatch(), "sent")
        moved.status shouldBe 200
        moved.body!!["data"]["sentOn"].asText() shouldBe today.toString()
        moved.body!!["data"]["autoReminders"].asInt() shouldBe 0
        reminders.sweep() shouldBe 0
    }

    @Test
    fun `the portal lists the lines of the groups the contact may upload for, with progress, and nothing else`() {
        val firm = newFirm()
        val who = accountant(firm)
        val client = someone()
        val entity = someone()
        val request = requestFor(who, client, null)
        val other = requestFor(who, someone(), null)
        val forEntity =
            create("requests", who, mapOf("clientId" to client, "entityIds" to listOf(someone()), "items" to lines())).also {
                it.status shouldBe
                    201
            }
        val uploader = contact(firm, client, listOf("upload"), listOf(entity))
        arrive(firm, client, itemIds(request)[0])
        val answer = get("portal/requests", uploader)
        answer.status shouldBe 200
        val items = answer.body!!["items"]
        items.map { it["id"].asText() } shouldContainExactly listOf(request.id)
        items[0]["progress"]["received"].asInt() shouldBe 1
        items[0]["progress"]["required"].asInt() shouldBe 2
        items[0]["lines"][0]["kind"].asText() shouldBe "bank_statements"
        items[0]["lines"][0]["received"].asBoolean() shouldBe true
        items[0].has("jobId") shouldBe false
        items.map { it["id"].asText() } shouldNotContain other.id
        items.map { it["id"].asText() } shouldNotContain forEntity.id
        get("portal/requests", contact(firm, client, listOf("approve"))).body!!["items"].size() shouldBe 0
        get("portal/requests", member(someone(), "partner")).body!!["items"].size() shouldBe 0
        get("portal/requests", contact(newFirm(), client, listOf("upload"))).body!!["items"].size() shouldBe 0
    }
}
