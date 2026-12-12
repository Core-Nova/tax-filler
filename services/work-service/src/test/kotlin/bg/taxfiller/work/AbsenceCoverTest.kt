package bg.taxfiller.work

import bg.taxfiller.messaging.CreateTask
import bg.taxfiller.messaging.Event
import bg.taxfiller.messaging.FirmEvents
import bg.taxfiller.messaging.MemberDeactivated
import bg.taxfiller.messaging.WorkEvents
import bg.taxfiller.records.AbsenceCover
import bg.taxfiller.work.event.WorkCommandListener
import bg.taxfiller.work.model.JobKind
import bg.taxfiller.work.service.AbsenceRouting
import com.fasterxml.jackson.databind.JsonNode
import io.kotest.matchers.collections.shouldContainExactly
import io.kotest.matchers.shouldBe
import org.junit.jupiter.api.Test
import org.springframework.beans.factory.annotation.Autowired
import java.time.Instant
import java.util.UUID

/** Absence and cover (AF05): which member gets a task the system makes, and how the returning member finds it. */
class AbsenceCoverTest : WorkTestBase() {
    @Autowired lateinit var commands: WorkCommandListener

    @Autowired lateinit var routing: AbsenceRouting

    private val today = AbsenceCover.dayOf(Instant.now())

    private fun command(
        assignee: Member,
        clientId: String? = null,
        chosen: Boolean? = null,
    ) = CreateTask(
        UUID.randomUUID(),
        Instant.now(),
        UUID.fromString(assignee.firm),
        assignee.sub,
        UUID.randomUUID(),
        "triage",
        "conversation:triage-item:${UUID.randomUUID()}",
        clientId?.let(UUID::fromString),
        null,
        UUID.fromString(assignee.sub),
        null,
        chosen,
    )

    /** The `data` of the task made for [assignee], as [reader] (the assignee unless named) sees it. */
    private fun taskFor(
        assignee: Member,
        clientId: String? = null,
        chosen: Boolean? = null,
    ): JsonNode {
        val command = command(assignee, clientId, chosen)
        repeat(2) {
            commands.onCreateTask(Event(WorkEvents.CREATE_TASK, json.writeValueAsBytes(command), command.eventId.toString(), 1))
        }
        return get("tasks/${command.taskId}", assignee).body!!["data"]
    }

    private fun staysWith(
        assignee: Member,
        data: JsonNode,
    ) {
        data["assigneeId"].asText() shouldBe assignee.sub
        data.has("coveredFor") shouldBe false
    }

    @Test
    fun `a task the system gives to a member who is away goes to their cover, and the list finds it by who was away`() {
        val firm = newFirm()
        val (anna, boris) = accountant(firm) to accountant(firm)
        val before = create("tasks", anna, mapOf("title" to "Example", "assigneeId" to anna.sub))
        val (annas, boriss) = joined(anna) to joined(boris)
        val absence = away(anna, annas, today, today, boriss)
        announce(absence)

        val routed = taskFor(anna)
        routed["assigneeId"].asText() shouldBe boris.sub
        routed["coveredFor"].asText() shouldBe anna.sub
        staysWith(anna, get("tasks/${before.id}", anna).body!!["data"])
        staysWith(anna, taskFor(anna, chosen = true))

        val found = get("tasks?coveredFor=${anna.sub}", anna).body!!["items"]
        found.map { it["data"]["assigneeId"].asText() } shouldContainExactly listOf(boris.sub)
        get("tasks?coveredFor=${boris.sub}", anna).body!!["items"].size() shouldBe 0
        get("tasks?coveredFor=${anna.sub}", accountant(newFirm())).body!!["items"].size() shouldBe 0

        back(absence)
        announce(absence)
        staysWith(anna, taskFor(anna))
    }

    @Test
    fun `only today's absence counts, with an active cover`() {
        val firm = newFirm()
        val (anna, boris) = accountant(firm) to accountant(firm)
        val (annas, boriss) = joined(anna) to joined(boris)
        away(anna, annas, today.minusDays(5), today.minusDays(1), boriss)
        away(anna, annas, today.plusDays(1), today.plusDays(5), boriss)
        staysWith(anna, taskFor(anna))
        away(anna, annas, today, today)
        staysWith(anna, taskFor(anna))
        away(anna, annas, today, today, boriss)
        taskFor(anna)["assigneeId"].asText() shouldBe boris.sub
        val off =
            MemberDeactivated(
                UUID.randomUUID(),
                Instant.now(),
                UUID.fromString(firm),
                UUID.randomUUID(),
                boriss,
                UUID.fromString(boris.sub),
                null,
            )
        memberEvents.onDeactivated(Event(FirmEvents.MEMBER_DEACTIVATED, json.writeValueAsBytes(off), off.eventId.toString(), 1))
        staysWith(anna, taskFor(anna))
    }

    @Test
    fun `two members covering each other keep their own, and a cover who is away hands on once`() {
        val firm = newFirm()
        val (anna, boris, vera) = List(3) { accountant(firm) }
        val (annas, boriss, veras) = listOf(anna, boris, vera).map(::joined)
        away(anna, annas, today, today, boriss)
        val mutual = away(boris, boriss, today, today, annas)
        staysWith(anna, taskFor(anna))
        staysWith(boris, taskFor(boris))
        back(mutual)
        away(boris, boriss, today, today, veras)
        val routed = taskFor(anna)
        routed["assigneeId"].asText() shouldBe vera.sub
        routed["coveredFor"].asText() shouldBe anna.sub
    }

    @Test
    fun `a cover who may not see the restricted client gets none of its tasks`() {
        val firm = newFirm()
        val (anna, boris) = accountant(firm) to accountant(firm)
        away(anna, joined(anna), today, today, joined(boris))
        val client = someone()
        restrict(firm, client, anna.sub)
        staysWith(anna, taskFor(anna, client))
        restrict(firm, client, anna.sub, boris.sub)
        taskFor(anna, client)["assigneeId"].asText() shouldBe boris.sub
    }

    @Test
    fun `nobody sets who was covered by hand, and it stays when the task is reassigned`() {
        val firm = newFirm()
        val (anna, boris) = accountant(firm) to accountant(firm)
        away(anna, joined(anna), today, today, joined(boris))
        val byHand = create("tasks", boris, mapOf("title" to "Example", "assigneeId" to anna.sub, "coveredFor" to boris.sub))
        staysWith(anna, byHand.body!!["data"])

        taskFor(anna)
        val routed = get("tasks?coveredFor=${anna.sub}", anna).body!!["items"].single()
        val id = routed["id"].asText()
        val edited = patch("tasks/$id", anna, "\"1\"", mapOf("assigneeId" to anna.sub, "coveredFor" to null))
        edited.body!!["data"]["assigneeId"].asText() shouldBe anna.sub
        edited.body["data"]["coveredFor"].asText() shouldBe anna.sub
    }

    @Test
    fun `a job the system makes for a preparer who is away follows the same rule, never to its reviewer`() {
        val firm = newFirm()
        val firmId = UUID.fromString(firm)
        val (anna, boris) = accountant(firm) to accountant(firm)
        away(anna, joined(anna), today, today, joined(boris))
        val job = json.createObjectNode().put("preparerId", anna.sub).put("clientId", someone())
        val routed = inFirm(firm) { routing.toCover(JobKind, firmId, job) }!!
        routed["preparerId"].asText() shouldBe boris.sub
        routed["coveredFor"].asText() shouldBe anna.sub
        val reviewed = job.deepCopy().put("reviewerId", boris.sub)
        inFirm(firm) { routing.toCover(JobKind, firmId, reviewed) } shouldBe null
        inFirm(firm) { routing.toCover(JobKind, firmId, json.createObjectNode()) } shouldBe null

        newJob(anna, extra = mapOf("preparerId" to anna.sub, "coveredFor" to boris.sub)).body!!["data"].has("coveredFor") shouldBe false
        get("jobs?coveredFor=${anna.sub}", anna).body!!["items"].size() shouldBe 0
        get("jobs", anna).body!!["items"].size() shouldBe 1
    }
}
