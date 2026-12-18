package bg.taxfiller.work

import com.fasterxml.jackson.databind.JsonNode
import io.kotest.matchers.shouldBe
import org.junit.jupiter.api.Test

/** AF36: the planner's week against capacity, and moving a job or task to another active member under the usual rules. */
class PlannerTest : WorkTestBase() {
    private val week = "2026-W50"

    private fun plan(who: Member): JsonNode = get("planner/week?week=$week", who).body!!

    private fun itemsOf(
        plan: JsonNode,
        member: Member,
    ): List<String> =
        plan["members"]
            .first { it["memberId"].asText() == member.sub }["items"]
            .map { it["id"].asText() }

    private fun move(
        who: Member,
        kind: String,
        id: String,
        to: String,
    ) = post("planner/moves", who, mapOf("kind" to kind, "id" to id, "memberId" to to))

    @Test
    fun `a week lists members against capacity with their jobs and tasks, and the work nobody has`() {
        val firm = newFirm()
        val partner = partner(firm)
        val one = accountant(firm)
        val two = accountant(firm)
        joined(partner)
        joined(one)
        joined(two)
        val job = newJob(partner, extra = mapOf("preparerId" to one.sub, "due" to "2026-12-09", "budgetHours" to 10))
        val task = create("tasks", partner, mapOf("title" to "Call", "assigneeId" to one.sub, "due" to "2026-12-10"))
        val loose = newJob(partner, extra = mapOf("due" to "2026-12-11"))
        newJob(partner, extra = mapOf("preparerId" to two.sub, "due" to "2026-12-21"))

        val plan = plan(partner)
        plan["week"].asText() shouldBe week
        itemsOf(plan, one).toSet() shouldBe setOf(job.id, task.id)
        itemsOf(plan, two) shouldBe emptyList()
        val own = plan["members"].first { it["memberId"].asText() == one.sub }
        own["capacityHours"].asText() shouldBe "40.00"
        own["plannedHours"].asText() shouldBe "10.00"
        own["items"].first { it["id"].asText() == job.id }["hoursLeft"].asText() shouldBe "10.00"
        plan["unassigned"].map { it["id"].asText() } shouldBe listOf(loose.id)
        get("planner/week", partner).status shouldBe 400
        get("planner/week?week=2026-W99", partner).status shouldBe 400
    }

    @Test
    fun `a job moves to another active member with a history line and the assigned event, and the planner follows`() {
        val firm = newFirm()
        val partner = partner(firm)
        val one = accountant(firm)
        val two = accountant(firm)
        joined(one)
        joined(two)
        val job = newJob(partner, extra = mapOf("preparerId" to one.sub, "due" to "2026-12-09", "budgetHours" to 4))
        move(one, "job", job.id, two.sub).status shouldBe 403
        val moved = move(partner, "job", job.id, two.sub)
        moved.status shouldBe 200
        moved.body!!["version"].asInt() shouldBe 2
        get("jobs/${job.id}", partner).body!!["data"]["preparerId"].asText() shouldBe two.sub
        val plan = plan(partner)
        itemsOf(plan, one) shouldBe emptyList()
        itemsOf(plan, two) shouldBe listOf(job.id)
        plan["members"].first { it["memberId"].asText() == two.sub }["plannedHours"].asText() shouldBe "4.00"
        get("jobs/${job.id}/history", partner).body!!["items"].first()["changes"].map { it.asText() } shouldBe listOf("preparerId")
        outboxWhere("work.job.assigned.v1", "firmId", firm).count { it["jobId"].asText() == job.id } shouldBe 2
    }

    @Test
    fun `a task moves to another member, and only an active member of the firm can be given work`() {
        val firm = newFirm()
        val partner = partner(firm)
        val one = accountant(firm)
        val two = accountant(firm)
        joined(one)
        joined(two)
        val task = create("tasks", partner, mapOf("title" to "Call", "assigneeId" to one.sub, "due" to "2026-12-10"))
        move(partner, "task", task.id, someone()).body!!["errors"][0]["code"].asText() shouldBe "not_member"
        move(partner, "task", someone(), two.sub).status shouldBe 404
        move(partner, "other", task.id, two.sub).status shouldBe 400
        move(partner, "task", task.id, two.sub).status shouldBe 200
        get("tasks/${task.id}", partner).body!!["data"]["assigneeId"].asText() shouldBe two.sub
        itemsOf(plan(partner), two) shouldBe listOf(task.id)
    }

    @Test
    fun `the rules of the record hold, the reviewer is not the preparer and a job in review keeps its preparer`() {
        val firm = newFirm()
        val partner = partner(firm)
        val one = accountant(firm)
        val two = accountant(firm)
        joined(one)
        joined(two)
        val job = newJob(partner, extra = mapOf("preparerId" to one.sub, "reviewerId" to two.sub, "due" to "2026-12-09"))
        move(partner, "job", job.id, two.sub).status shouldBe 403
        get("jobs/${job.id}", partner).body!!["data"]["preparerId"].asText() shouldBe one.sub
        move(partner, "job", job.id, one.sub).status shouldBe 200
    }

    @Test
    fun `work of a restricted client is left out of the items for a member who may not see it, and another firm sees nothing`() {
        val firm = newFirm()
        val partner = partner(firm)
        val one = accountant(firm)
        joined(one)
        val client = someone()
        val job = newJob(partner, client, mapOf("preparerId" to one.sub, "due" to "2026-12-09"))
        restrict(firm, client, partner.sub)
        val reader = member(firm, "read-only")
        itemsOf(plan(reader), one) shouldBe emptyList()
        itemsOf(plan(partner), one) shouldBe listOf(job.id)
        plan(partner(newFirm()))["members"].size() shouldBe 0
        move(partner(newFirm()), "job", job.id, one.sub).status shouldBe 404
    }
}
