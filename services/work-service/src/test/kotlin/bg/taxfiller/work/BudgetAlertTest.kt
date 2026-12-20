package bg.taxfiller.work

import io.kotest.matchers.shouldBe
import io.kotest.matchers.string.shouldNotContain
import org.junit.jupiter.api.Test

/** AF36: a job's preparer and reviewer are told once when the hours logged reach 80 and 100 per cent of its budget hours. */
class BudgetAlertTest : WorkTestBase() {
    private fun log(
        who: Member,
        job: String,
        minutes: Int,
    ) = create("time-entries", who, mapOf("memberId" to who.sub, "jobId" to job, "date" to "2026-12-07", "minutes" to minutes)).status

    private fun alerts(
        firm: String,
        key: String,
        job: String,
    ) = outboxWhere("notify.requested", "eventKey", key).filter { it["firmId"].asText() == firm && it["refs"]["jobId"].asText() == job }

    @Test
    fun `each threshold alerts once, a jump alerts for the highest, and the alert names ids and the share only`() {
        val firm = newFirm()
        val partner = partner(firm)
        val me = accountant(firm)
        val job = newJob(partner, extra = mapOf("preparerId" to me.sub, "reviewerId" to partner.sub, "budgetHours" to 10))
        log(me, job.id, 420) shouldBe 201
        alerts(firm, "work.budget.warning", job.id).size shouldBe 0
        log(me, job.id, 60) shouldBe 201
        val warning = alerts(firm, "work.budget.warning", job.id).single()
        warning["recipientIds"].map { it.asText() }.toSet() shouldBe setOf(me.sub, partner.sub)
        warning["refs"]["percent"].asText() shouldBe "80"
        warning["recipientAudience"].asText() shouldBe "member"
        warning.toString() shouldNotContain "hours"
        log(me, job.id, 30) shouldBe 201
        alerts(firm, "work.budget.warning", job.id).size shouldBe 1
        alerts(firm, "work.budget.exceeded", job.id).size shouldBe 0
        log(me, job.id, 120) shouldBe 201
        alerts(firm, "work.budget.exceeded", job.id).single()["refs"]["percent"].asText() shouldBe "100"
        log(me, job.id, 60) shouldBe 201
        alerts(firm, "work.budget.exceeded", job.id).size shouldBe 1
    }

    @Test
    fun `a jump past both thresholds sends one alert, and a job without a budget sends none`() {
        val firm = newFirm()
        val partner = partner(firm)
        val me = accountant(firm)
        val job = newJob(partner, extra = mapOf("preparerId" to me.sub, "budgetHours" to 2))
        log(me, job.id, 300) shouldBe 201
        alerts(firm, "work.budget.warning", job.id).size shouldBe 0
        alerts(firm, "work.budget.exceeded", job.id).single()["recipientIds"].map { it.asText() } shouldBe listOf(me.sub)
        val free = newJob(partner, extra = mapOf("preparerId" to me.sub))
        log(me, free.id, 600) shouldBe 201
        alerts(firm, "work.budget.exceeded", free.id).size shouldBe 0
    }
}
