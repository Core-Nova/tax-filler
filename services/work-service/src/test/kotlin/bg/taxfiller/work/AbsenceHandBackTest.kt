package bg.taxfiller.work

import bg.taxfiller.records.AbsenceCover
import bg.taxfiller.work.service.AbsenceCoverService
import io.kotest.matchers.shouldBe
import org.junit.jupiter.api.Test
import org.springframework.beans.factory.annotation.Autowired
import java.time.Instant

/** Absence cover for open tasks (AF05, flag `firm.absence_cover`): the sweep moves what falls due while away, the hand-back lists it. */
class AbsenceHandBackTest : WorkTestBase() {
    @Autowired lateinit var cover: AbsenceCoverService

    private val today = AbsenceCover.dayOf(Instant.now())

    private fun task(
        who: Member,
        due: java.time.LocalDate?,
        client: String? = null,
    ): String {
        val body = mutableMapOf<String, Any?>("title" to "Example", "assigneeId" to who.sub)
        if (due != null) body["due"] = due.toString()
        if (client != null) body["clientId"] = client
        return create("tasks", who, body).id
    }

    private fun data(
        id: String,
        who: Member,
    ) = get("tasks/$id", who).body!!["data"]

    @Test
    fun `the sweep gives an open task due while the assignee is away to the cover, keeping who was away`() {
        val firm = newFirm()
        val (anna, boris) = accountant(firm) to accountant(firm)
        val absence = away(anna, joined(anna), today, today.plusDays(3), joined(boris))
        val inside = task(anna, today.plusDays(2))
        val outside = task(anna, today.plusDays(9))
        val undated = task(anna, null)

        cover.sweep()
        data(inside, anna)["assigneeId"].asText() shouldBe boris.sub
        data(inside, anna)["coveredFor"].asText() shouldBe anna.sub
        data(outside, anna)["assigneeId"].asText() shouldBe anna.sub
        data(undated, anna)["assigneeId"].asText() shouldBe anna.sub
        val version = get("tasks/$inside", anna).body!!["version"].asInt()
        cover.sweep()
        back(absence)
        cover.sweep()
        get("tasks/$inside", anna).body!!["version"].asInt() shouldBe version
    }

    @Test
    fun `no cover, a finished task, a cover who may not see the client and another firm's absence move nothing`() {
        val firm = newFirm()
        val (anna, boris) = accountant(firm) to accountant(firm)
        val annas = joined(anna)
        away(anna, annas, today, today.plusDays(1))
        val noCover = task(anna, today)
        cover.sweep()
        data(noCover, anna)["assigneeId"].asText() shouldBe anna.sub

        away(anna, annas, today, today.plusDays(1), joined(boris))
        val done = task(anna, today)
        val started = move("tasks/$done", anna, get("tasks/$done", anna).ifMatch(), "in_progress")
        started.status shouldBe 200
        move("tasks/$done", anna, started.ifMatch(), "done").status shouldBe 200
        val client = someone()
        restrict(firm, client, anna.sub)
        val hidden = task(anna, today, client)
        cover.sweep()
        data(noCover, anna)["assigneeId"].asText() shouldBe boris.sub
        data(done, anna)["assigneeId"].asText() shouldBe anna.sub
        data(hidden, anna)["assigneeId"].asText() shouldBe anna.sub
        val elsewhere = accountant(newFirm())
        data(task(elsewhere, today), elsewhere)["assigneeId"].asText() shouldBe elsewhere.sub
    }

    @Test
    fun `the member who is back gets what the cover handled, and only their own`() {
        val firm = newFirm()
        val (anna, boris) = accountant(firm) to accountant(firm)
        val (annas, boriss) = joined(anna) to joined(boris)
        away(anna, annas, today.minusDays(4), today.minusDays(1), boriss)
        get("hand-back", anna).body!!["summary"]["taskIds"].size() shouldBe 0

        val moved = task(anna, today)
        // the sweep only looks at today: make the absence run today, move, then let it end
        val running = away(anna, annas, today, today, boriss)
        cover.sweep()
        back(running)
        away(anna, annas, today.minusDays(4), today.minusDays(1), boriss)
        val summary = get("hand-back", anna).body!!["summary"]
        summary["taskIds"].map { it.asText() } shouldBe listOf(moved)
        summary["tasksOpen"].asInt() shouldBe 1
        summary["tasksDone"].asInt() shouldBe 0
        summary["coverId"].asText() shouldBe boris.sub
        get("hand-back", boris).body!!["summary"].isNull shouldBe true
        get("hand-back", accountant(newFirm())).body!!["summary"].isNull shouldBe true
    }
}
