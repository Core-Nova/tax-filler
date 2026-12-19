package bg.taxfiller.insights

import bg.taxfiller.insights.config.TemplateTransactionRunner
import bg.taxfiller.insights.model.StreamReplay
import bg.taxfiller.insights.model.Subscription
import bg.taxfiller.insights.service.RebuildService
import bg.taxfiller.messaging.AuditEvents
import bg.taxfiller.messaging.CommandPublisher
import bg.taxfiller.messaging.Event
import bg.taxfiller.messaging.FirmEvents
import bg.taxfiller.messaging.JobStatusChanged
import bg.taxfiller.messaging.MemberDeactivated
import bg.taxfiller.messaging.OutboxRelay
import bg.taxfiller.messaging.OutboxStore
import bg.taxfiller.messaging.WorkEvents
import io.kotest.matchers.collections.shouldContain
import io.kotest.matchers.shouldBe
import org.junit.jupiter.api.Test
import org.springframework.beans.factory.annotation.Autowired
import java.time.Clock
import java.util.UUID
import java.util.concurrent.CopyOnWriteArrayList

/** Row-level security, identity's events, the decision records in the outbox and the rebuild from the streams. */
class IsolationAndEventsTest : InsightsTestBase() {
    @Autowired lateinit var outbox: OutboxStore

    private fun count(
        table: String,
        firm: String?,
    ): Int = inFirm(firm) { jdbc.sql("select count(*) from $table").query(Int::class.java).single() }

    @Test
    fun `row-level security shows a query only the rows of the firm it bound, and none without a firm`() {
        val firm = newFirm()
        val me = accountant(firm)
        val client = someone()
        val jobId = job(firm, JobSpec(client, "in_progress", me.sub, null, today))
        restrict(firm, client, me.sub)
        away(firm, joined(me), today, today)
        timeLogged(firm, EntrySpec(me.sub, today, 30, jobId, client))
        val doc =
            bg.taxfiller.messaging.SearchDocChanged(
                UUID.randomUUID(),
                TEST_NOW,
                UUID.fromString(firm),
                null,
                "client",
                UUID.fromString(client),
                UUID.fromString(client),
                null,
                "Примерен клиент",
            )
        deliver(bg.taxfiller.messaging.SearchEvents.DOC_UPSERTED, doc)
        val missed =
            bg.taxfiller.messaging.DeadlineAlert(
                UUID.randomUUID(),
                TEST_NOW,
                UUID.fromString(firm),
                null,
                UUID.randomUUID(),
                1,
                UUID.fromString(jobId),
            )
        deliver(WorkEvents.DEADLINE_MISSED, missed)
        listOf(
            "job_fact",
            "deadline_fact",
            "client_access",
            "member_status",
            "projection_state",
            "time_entry_fact",
            "absence_fact",
            "member_directory",
            "search_doc",
        ).forEach { table ->
            (count(table, firm) > 0) shouldBe true
            count(table, newFirm()) shouldBe 0
            count(table, null) shouldBe 0
        }
        inFirm(newFirm()) { jdbc.sql("update job_fact set status = status").update() } shouldBe 0
    }

    @Test
    fun `a member deactivated in identity is refused at once, and let in again when they rejoin`() {
        val firm = newFirm()
        val me = accountant(firm)
        val off =
            MemberDeactivated(
                UUID.randomUUID(),
                TEST_NOW,
                UUID.fromString(firm),
                UUID.randomUUID(),
                UUID.randomUUID(),
                UUID.fromString(me.sub),
                null,
            )
        deliver(FirmEvents.MEMBER_DEACTIVATED, off)
        today(me).code shouldBe "member_inactive"
        joined(me)
        today(me).status shouldBe 200
    }

    @Test
    fun `every access decision goes to the outbox as a decision record, with ids only`() {
        val firm = newFirm()
        val partner = partner(firm)
        val colleague = accountant(firm)
        joined(colleague)
        today(partner, colleague.sub).status shouldBe 200
        val sent = CopyOnWriteArrayList<Pair<String, String>>()
        val publisher =
            object : CommandPublisher {
                override fun publish(
                    subject: String,
                    messageId: String,
                    data: ByteArray,
                ) {
                    sent += subject to String(data)
                }
            }
        // test-quality: allow-clock the relay compares next_attempt_at, which the database sets with its own now()
        val relay = OutboxRelay(outbox, publisher, TemplateTransactionRunner(tx), Clock.systemUTC())
        while (relay.runOnce() > 0) {
            // drain every pending row, other tests' included
        }
        val mine = sent.filter { it.second.contains(partner.sub) }
        mine.map { it.first }.toSet() shouldBe setOf(AuditEvents.DECISION)
        mine.map { json.readTree(it.second)["permission"].asText() }.toSet() shouldContain "firm.manage"
    }

    @Test
    fun `the rebuild replays the streams through the same handlers, and a second rebuild changes nothing`() {
        val firm = newFirm()
        val me = accountant(firm)
        val client = someone()
        val stored =
            JobStatusChanged(
                UUID.randomUUID(),
                TEST_NOW,
                UUID.fromString(firm),
                null,
                UUID.randomUUID(),
                UUID.fromString(client),
                "waiting",
                "in_progress",
                listOf(me.sub),
                me.sub,
                null,
                today,
            )
        val streams =
            mapOf(
                WorkEvents.JOB_STATUS_CHANGED to listOf(Event(WorkEvents.JOB_STATUS_CHANGED, json.writeValueAsBytes(stored), null, 1)),
            )
        val replay = StreamReplay { s: Subscription -> streams[s.subject].orEmpty().onEach(s.handler).size }
        val rebuild = RebuildService(replay, subscriptions.all)
        rebuild.rebuild()[WorkEvents.JOB_STATUS_CHANGED] shouldBe 1
        rebuild.rebuild()
        today(me).count("myWork.dueToday") shouldBe 1
        count("job_fact", firm) shouldBe 1
    }
}
