package bg.taxfiller.work

import bg.taxfiller.messaging.AuditEvents
import bg.taxfiller.messaging.CommandPublisher
import bg.taxfiller.messaging.CreateFromTemplate
import bg.taxfiller.messaging.CreateTask
import bg.taxfiller.messaging.Event
import bg.taxfiller.messaging.FirmEvents
import bg.taxfiller.messaging.MemberDeactivated
import bg.taxfiller.messaging.MemberJoined
import bg.taxfiller.messaging.OutboxRelay
import bg.taxfiller.messaging.OutboxStore
import bg.taxfiller.messaging.PortalAccessChanged
import bg.taxfiller.messaging.PracticeEvents
import bg.taxfiller.messaging.ProposalSigned
import bg.taxfiller.messaging.SignedEngagement
import bg.taxfiller.messaging.WorkEvents
import bg.taxfiller.work.config.TemplateTransactionRunner
import bg.taxfiller.work.event.MemberEventsListener
import bg.taxfiller.work.event.WorkCommandListener
import io.kotest.matchers.collections.shouldContain
import io.kotest.matchers.collections.shouldContainExactlyInAnyOrder
import io.kotest.matchers.shouldBe
import io.kotest.matchers.string.shouldNotContain
import org.junit.jupiter.api.Test
import org.springframework.beans.factory.annotation.Autowired
import java.time.Clock
import java.time.LocalDate
import java.util.UUID
import java.util.concurrent.CopyOnWriteArrayList

/** Row-level security, identity's and practice's events, the work command and the outbox relay. */
class IsolationAndEventsTest : WorkTestBase() {
    @Autowired lateinit var members: MemberEventsListener

    @Autowired lateinit var commands: WorkCommandListener

    @Autowired lateinit var outbox: OutboxStore

    private fun count(
        table: String,
        firm: String?,
    ): Int = inFirm(firm) { jdbc.sql("select count(*) from $table").query(Int::class.java).single() }

    private fun event(
        subject: String,
        payload: Any,
        id: UUID,
    ) = Event(subject, json.writeValueAsBytes(payload), id.toString(), 1)

    @Test
    fun `row-level security shows a query only the rows of the firm it bound, and none without a firm`() {
        val firm = newFirm()
        val accountant = accountant(firm)
        val client = someone()
        val job = newJob(accountant, client)
        create("tasks", accountant, mapOf("title" to "Example", "jobId" to job.id)).status shouldBe 201
        val request = mapOf("clientId" to client, "items" to listOf(mapOf("title" to "Example")))
        create("requests", accountant, request).status shouldBe 201
        val slot =
            create(
                "slots",
                accountant,
                mapOf(
                    "memberId" to accountant.sub,
                    "start" to "2026-12-15T10:00:00Z",
                    "end" to "2026-12-15T11:00:00Z",
                ),
            )
        val meeting = mapOf("title" to "Example", "clientId" to client, "start" to "2026-12-15T10:00:00Z", "slotId" to slot.id)
        create("meetings", accountant, meeting).status shouldBe 201
        val letter = mapOf("title" to "Example", "clientId" to client, "entityId" to someone(), "due" to "2026-12-20")
        create("nra-letters", accountant, letter).status shouldBe 201
        var inReview = move("jobs/${job.id}", accountant, job.ifMatch(), "in_progress")
        inReview = move("jobs/${job.id}", accountant, inReview.ifMatch(), "review")
        move("jobs/${job.id}", accountant(firm), inReview.ifMatch(), "client_approval").status shouldBe 200
        contact(firm, client, listOf("approve"))
        restrict(firm, client, accountant.sub)
        val tables =
            listOf(
                "job",
                "task",
                "job_checklist",
                "record_activity",
                "idempotency_key",
                "client_access",
                "doc_request",
                "meeting",
                "slot",
                "nra_letter",
                "approval",
                "portal_access",
            )
        tables.forEach { table ->
            (count(table, firm) > 0) shouldBe true
            count(table, newFirm()) shouldBe 0
            count(table, null) shouldBe 0
        }
        val foreignUpdate =
            inFirm(newFirm()) { jdbc.sql("update job set data = data where id = ?").param(UUID.fromString(job.id)).update() }
        foreignUpdate shouldBe 0
    }

    @Test
    fun `a member deactivated in identity is refused at once, and let in again when they rejoin`() {
        val firm = newFirm()
        val partner = partner(firm)
        val accountant = accountant(firm)
        val job = newJob(partner)
        val user = UUID.fromString(accountant.sub)
        val firmId = UUID.fromString(firm)
        val off = MemberDeactivated(UUID.randomUUID(), TEST_NOW, firmId, UUID.fromString(partner.sub), UUID.randomUUID(), user, null)
        members.onDeactivated(event(FirmEvents.MEMBER_DEACTIVATED, off, off.eventId))
        get("jobs/${job.id}", accountant).code shouldBe "member_inactive"
        get("tasks", accountant).code shouldBe "member_inactive"
        val on =
            MemberJoined(
                UUID.randomUUID(),
                TEST_NOW,
                firmId,
                UUID.fromString(partner.sub),
                UUID.randomUUID(),
                user,
                listOf("accountant"),
            )
        members.onJoined(event(FirmEvents.MEMBER_JOINED, on, on.eventId))
        get("jobs/${job.id}", accountant).status shouldBe 200
    }

    @Test
    fun `a signed proposal makes one waiting job per engagement, once, and a template command one more`() {
        val firm = newFirm()
        val partner = partner(firm)
        val client = UUID.randomUUID()
        val entity = UUID.randomUUID()
        val vat = SignedEngagement(UUID.randomUUID(), entity, "vat_monthly", "2026-12")
        val annual = SignedEngagement(UUID.randomUUID(), entity, "annual_accounts", "2026")
        val signed =
            ProposalSigned(UUID.randomUUID(), TEST_NOW, UUID.fromString(firm), null, UUID.randomUUID(), client, listOf(vat, annual))
        practice.onProposalSigned(event(PracticeEvents.PROPOSAL_SIGNED, signed, signed.eventId))
        practice.onProposalSigned(event(PracticeEvents.PROPOSAL_SIGNED, signed, signed.eventId))
        val again = signed.copy(eventId = UUID.randomUUID())
        practice.onProposalSigned(event(PracticeEvents.PROPOSAL_SIGNED, again, again.eventId))
        val jobs = get("jobs?client=$client", partner).body!!["items"]
        jobs.size() shouldBe 2
        jobs.map { it["data"]["engagementId"].asText() } shouldContainExactlyInAnyOrder
            listOf(vat.engagementId.toString(), annual.engagementId.toString())
        jobs.forEach {
            it["status"]["key"].asText() shouldBe "waiting"
            it["data"]["entityId"].asText() shouldBe entity.toString()
        }
        jobs.map { it["data"]["title"].asText() } shouldContainExactlyInAnyOrder listOf("vat_monthly 2026-12", "annual_accounts 2026")
        get("jobs/${jobs[0]["id"].asText()}/history", partner).body!!["items"][0]["actorId"].asText() shouldBe "system"

        val command =
            CreateFromTemplate(
                UUID.randomUUID(),
                TEST_NOW,
                UUID.fromString(firm),
                null,
                UUID.randomUUID(),
                client,
                "automation",
                null,
                "2027-01",
                entity,
                "payroll",
            )
        commands.onCreateFromTemplate(event(WorkEvents.CREATE_FROM_TEMPLATE, command, command.eventId))
        val noEntity = command.copy(eventId = UUID.randomUUID(), entityId = null)
        commands.onCreateFromTemplate(event(WorkEvents.CREATE_FROM_TEMPLATE, noEntity, noEntity.eventId))
        get("jobs?client=$client", partner).body!!["items"].size() shouldBe 3
    }

    @Test
    fun `a create_task command makes one task with the id and source it names, as the system, and no text`() {
        val firm = newFirm()
        val accountant = accountant(firm)
        val client = UUID.randomUUID()
        val entity = UUID.randomUUID()
        val taskId = UUID.randomUUID()
        val source = "conversation:triage-item:${UUID.randomUUID()}"
        val command =
            CreateTask(
                UUID.randomUUID(),
                TEST_NOW,
                UUID.fromString(firm),
                accountant.sub,
                taskId,
                "triage",
                source,
                client,
                entity,
                UUID.fromString(accountant.sub),
                LocalDate.of(2026, 12, 31),
            )
        commands.onCreateTask(event(WorkEvents.CREATE_TASK, command, command.eventId))
        commands.onCreateTask(event(WorkEvents.CREATE_TASK, command, command.eventId))
        val again = command.copy(eventId = UUID.randomUUID())
        commands.onCreateTask(event(WorkEvents.CREATE_TASK, again, again.eventId))
        val task = get("tasks/$taskId", accountant)
        task.status shouldBe 200
        val data = task.body!!["data"]
        data["title"].asText() shouldBe "Task from a record"
        data["source"].asText() shouldBe "triage"
        data["sourceRef"].asText() shouldBe source
        data["clientId"].asText() shouldBe client.toString()
        data["entityId"].asText() shouldBe entity.toString()
        data["assigneeId"].asText() shouldBe accountant.sub
        data["due"].asText() shouldBe "2026-12-31"
        get("tasks?client=$client", accountant).body!!["items"].size() shouldBe 1
        get("tasks/$taskId/history", accountant).body!!["items"][0]["actorId"].asText() shouldBe "system"
        val edited = patch("tasks/$taskId", accountant, task.ifMatch(), mapOf("sourceRef" to "work:job:${UUID.randomUUID()}"))
        edited.body!!["data"]["sourceRef"].asText() shouldBe source

        val firmWide = command.copy(eventId = UUID.randomUUID(), taskId = UUID.randomUUID(), clientId = null, due = null)
        commands.onCreateTask(event(WorkEvents.CREATE_TASK, firmWide, firmWide.eventId))
        val plain = get("tasks/${firmWide.taskId}", accountant).body!!["data"]
        plain.has("clientId") shouldBe false
        plain.has("entityId") shouldBe false
    }

    @Test
    fun `practice's portal access events reach the projection`() {
        val firm = newFirm()
        val access =
            PortalAccessChanged(
                UUID.randomUUID(),
                TEST_NOW,
                UUID.fromString(firm),
                null,
                UUID.randomUUID(),
                UUID.randomUUID(),
                UUID.randomUUID(),
                someone(),
                true,
                listOf("approve"),
                emptyList(),
            )
        practice.onPortalAccessChanged(event(PracticeEvents.PORTAL_ACCESS_CHANGED, access, access.eventId))
        count("portal_access", firm) shouldBe 1
        count("portal_access", newFirm()) shouldBe 0
        val removed = access.copy(eventId = UUID.randomUUID(), active = false)
        practice.onPortalAccessChanged(event(PracticeEvents.PORTAL_ACCESS_CHANGED, removed, removed.eventId))
        count("portal_access", firm) shouldBe 0
    }

    @Test
    fun `the relay publishes work events and decision records with their ids, a title only in the search feed`() {
        val accountant = accountant(newFirm())
        val job = newJob(accountant, extra = mapOf("title" to "Example Secret Title"))
        move("jobs/${job.id}", accountant, job.ifMatch(), "in_progress").status shouldBe 200
        val sent = CopyOnWriteArrayList<Triple<String, String, String>>()
        val publisher =
            object : CommandPublisher {
                override fun publish(
                    subject: String,
                    messageId: String,
                    data: ByteArray,
                ) {
                    sent += Triple(subject, messageId, String(data))
                }
            }
        // test-quality: allow-clock the relay compares next_attempt_at, which the database sets with its own now()
        val relay = OutboxRelay(outbox, publisher, TemplateTransactionRunner(tx), Clock.systemUTC())
        while (relay.runOnce() > 0) {
            // drain every pending row, other tests' included
        }
        val moved = sent.filter { it.first == WorkEvents.JOB_STATUS_CHANGED && it.third.contains(job.id) }
        moved.size shouldBe 1
        json.readTree(moved[0].third)["eventId"].asText() shouldBe moved[0].second
        sent.map { it.first } shouldContain AuditEvents.DECISION
        // the search feed (AX12) is the one channel that carries a title, as the label
        sent.filterNot { it.first.startsWith("search.") }.forEach { it.third shouldNotContain "Example Secret Title" }
    }
}
