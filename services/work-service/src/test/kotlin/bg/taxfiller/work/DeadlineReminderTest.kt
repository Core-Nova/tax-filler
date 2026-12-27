package bg.taxfiller.work

import bg.taxfiller.messaging.ClientAccessChanged
import bg.taxfiller.messaging.Event
import bg.taxfiller.messaging.PracticeEvents
import bg.taxfiller.records.AbsenceCover
import bg.taxfiller.work.service.DeadlineReminders
import com.fasterxml.jackson.databind.JsonNode
import io.kotest.matchers.collections.shouldContainExactly
import io.kotest.matchers.collections.shouldContainExactlyInAnyOrder
import io.kotest.matchers.shouldBe
import io.kotest.matchers.string.shouldNotContain
import org.junit.jupiter.api.Test
import org.springframework.beans.factory.annotation.Autowired
import java.time.LocalDate
import java.util.UUID

/** TX30: an open deadline is told about once per step to whoever does the work, and announced as over when it is met or moved. */
class DeadlineReminderTest : WorkTestBase() {
    @Autowired lateinit var reminders: DeadlineReminders

    private val today: LocalDate = LocalDate.ofInstant(TEST_NOW, AbsenceCover.FIRM_ZONE)

    private fun deadline(
        who: Member,
        dueInDays: Long,
        extra: Map<String, Any?> = emptyMap(),
    ): Answer {
        val body =
            mapOf(
                "entityId" to someone(),
                "ruleKey" to "example-return",
                "title" to "Private title example",
                "due" to today.plusDays(dueInDays).toString(),
            )
        return create("deadlines", who, body + extra).also { it.status shouldBe 201 }
    }

    private fun events(
        kind: String,
        deadline: Answer,
    ): List<JsonNode> = outboxWhere("work.deadline.$kind.v1", "deadlineId", deadline.id)

    private fun notices(
        firm: String,
        key: String,
    ): List<List<String>> =
        outboxWhere("notify.requested", "eventKey", "work.deadline.$key")
            .filter { it["firmId"].asText() == firm }
            .map { notice -> notice["recipientIds"].map { it.asText() } }

    private fun lead(
        firm: String,
        client: String,
        lead: Member,
        backup: Member? = null,
    ) {
        val firmId = UUID.fromString(firm)
        val event =
            ClientAccessChanged(
                UUID.randomUUID(),
                TEST_NOW,
                firmId,
                null,
                UUID.fromString(client),
                false,
                emptyList(),
                leadId = lead.sub,
                backupId = backup?.sub,
            )
        practice.onClientAccessChanged(
            Event(PracticeEvents.CLIENT_ACCESS_CHANGED, json.writeValueAsBytes(event), event.eventId.toString(), 1),
        )
    }

    @Test
    fun `each step is told about once, to the preparer in one notice, with ids and days only`() {
        val firm = newFirm()
        val me = accountant(firm).also { joined(it) }
        accountant(firm).also { joined(it) }
        val job = newJob(me, extra = mapOf("preparerId" to me.sub))
        val week = deadline(me, 6, mapOf("jobId" to job.id))
        val tomorrow = deadline(me, 1, mapOf("jobId" to job.id))
        val far = deadline(me, 8, mapOf("jobId" to job.id))
        val passed = deadline(me, -2, mapOf("jobId" to job.id))
        val old = deadline(me, -15, mapOf("jobId" to job.id))
        reminders.sweep()
        reminders.sweep()

        val soon = events("due_soon", week).single()
        soon["days"].asInt() shouldBe 6
        soon["jobId"].asText() shouldBe job.id
        soon["clientId"].asText() shouldBe job.body!!["data"]["clientId"].asText()
        soon.toString() shouldNotContain "Private title"
        events("due_soon", tomorrow).map { it["days"].asInt() } shouldContainExactly listOf(1)
        events("missed", passed).map { it["days"].asInt() } shouldContainExactly listOf(2)
        listOf(far, old).flatMap { events("due_soon", it) + events("missed", it) }.size shouldBe 0
        notices(firm, "due_soon") shouldContainExactly listOf(listOf(me.sub))
        notices(firm, "overdue") shouldContainExactly listOf(listOf(me.sub))
        // the firm decides whether it was filed: the record itself does not move
        get("deadlines/${passed.id}", me).body!!["status"]["key"].asText() shouldBe "upcoming"
    }

    @Test
    fun `a met deadline is announced as over, one that moved is over and told about again, a filed job is left alone`() {
        val firm = newFirm()
        val me = accountant(firm).also { joined(it) }
        val met = deadline(me, 5)
        val moved = deadline(me, 3)
        val gone = deadline(me, 4)
        val marked = deadline(me, -1)
        val quiet = deadline(me, 30)
        reminders.sweep()
        move("deadlines/${met.id}", me, met.ifMatch(), "met").status shouldBe 200
        move("deadlines/${quiet.id}", me, quiet.ifMatch(), "met").status shouldBe 200
        move("deadlines/${marked.id}", me, marked.ifMatch(), "missed").status shouldBe 200
        delete("deadlines/${gone.id}", me, gone.ifMatch()).status shouldBe 204
        patch("deadlines/${moved.id}", me, moved.ifMatch(), mapOf("due" to today.plusDays(6).toString())).status shouldBe 200
        reminders.sweep()

        listOf(met, moved, gone).forEach { events("closed", it).size shouldBe 1 }
        listOf(marked, quiet).forEach { events("closed", it).size shouldBe 0 }
        events("due_soon", moved).map { it["days"].asInt() } shouldContainExactly listOf(3, 6)
        reminders.sweep()
        events("closed", met).size shouldBe 1
    }

    @Test
    fun `without a job the client's lead hears of it, else the backup, and the cover of a person who is away`() {
        val firm = newFirm()
        val lead = accountant(firm).also { joined(it) }
        val backup = accountant(firm).also { joined(it) }
        val left = accountant(firm)
        val away = accountant(firm)
        val awayMembership = joined(away)
        val cover = accountant(firm)
        val coverMembership = joined(cover)
        away(away, awayMembership, today.minusDays(1), today.plusDays(3), coverMembership)
        val clients = List(3) { someone() }
        lead(firm, clients[0], lead, backup)
        lead(firm, clients[1], left, backup)
        lead(firm, clients[2], away)
        clients.forEach { deadline(lead, 2, mapOf("clientId" to it)) }
        reminders.sweep()
        notices(firm, "due_soon").single() shouldContainExactlyInAnyOrder listOf(lead.sub, backup.sub, cover.sub)
    }

    @Test
    fun `nobody known to tell still announces the deadline, and a firm of one is told`() {
        val firm = newFirm()
        val one = partner(firm).also { joined(it) }
        deadline(one, 2)
        val large = newFirm()
        val first = partner(large).also { joined(it) }
        accountant(large).also { joined(it) }
        val open = deadline(first, 2)
        reminders.sweep()
        notices(firm, "due_soon") shouldContainExactly listOf(listOf(one.sub))
        notices(large, "due_soon").size shouldBe 0
        events("due_soon", open).size shouldBe 1
    }
}
