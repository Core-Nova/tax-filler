package bg.taxfiller.work

import io.kotest.matchers.shouldBe
import io.kotest.matchers.string.shouldNotContain
import org.junit.jupiter.api.Test

/**
 * AF36: a job's money budget (`budgetAmount`) is checked against its priced billable time (AF24 rates of the day each
 * entry was logged); the preparer and reviewer are told once at 80 and at 100 per cent, by the path of the hours budget.
 */
class BudgetValueAlertTest : TimeTrackingTestBase() {
    private fun budget(amount: String = "100.00") = mapOf("budgetAmount" to mapOf("amount" to amount, "currency" to "EUR"))

    private fun log(
        who: Member,
        job: String,
        minutes: Int,
        billable: Boolean = true,
    ) = create(
        "time-entries",
        who,
        mapOf("memberId" to who.sub, "jobId" to job, "date" to "2026-12-07", "minutes" to minutes, "billable" to billable),
    ).status

    private fun alerts(
        firm: String,
        key: String,
        job: String,
    ) = outboxWhere("notify.requested", "eventKey", key).filter { it["firmId"].asText() == firm && it["refs"]["jobId"].asText() == job }

    @Test
    fun `priced time alerts once at 80 and once at 100 per cent, naming ids and the share only`() {
        val firm = newFirm()
        val partner = partner(firm)
        val me = accountant(firm)
        joined(me)
        setRate(partner, me, 60.0, null)
        val job = newJob(partner, extra = mapOf("preparerId" to me.sub, "reviewerId" to partner.sub) + budget())
        log(me, job.id, 60) shouldBe 201
        alerts(firm, "work.budget.warning", job.id).size shouldBe 0
        log(me, job.id, 20) shouldBe 201
        val warning = alerts(firm, "work.budget.warning", job.id).single()
        warning["recipientIds"].map { it.asText() }.toSet() shouldBe setOf(me.sub, partner.sub)
        warning["refs"]["percent"].asText() shouldBe "80"
        warning.toString() shouldNotContain "100.00"
        log(me, job.id, 10) shouldBe 201
        alerts(firm, "work.budget.warning", job.id).size shouldBe 1
        log(me, job.id, 20) shouldBe 201
        alerts(firm, "work.budget.exceeded", job.id).single()["refs"]["percent"].asText() shouldBe "100"
        log(me, job.id, 60) shouldBe 201
        alerts(firm, "work.budget.exceeded", job.id).size shouldBe 1
    }

    @Test
    fun `time that is not billable or has no rate does not count, and a job without a money budget sends nothing`() {
        val firm = newFirm()
        val partner = partner(firm)
        val me = accountant(firm)
        val unrated = accountant(firm)
        joined(me)
        joined(unrated)
        setRate(partner, me, 60.0, null)
        val job = newJob(partner, extra = mapOf("preparerId" to me.sub) + budget("50.00"))
        log(me, job.id, 600, billable = false) shouldBe 201
        log(unrated, job.id, 600) shouldBe 201
        alerts(firm, "work.budget.exceeded", job.id).size shouldBe 0
        log(me, job.id, 60) shouldBe 201
        alerts(firm, "work.budget.exceeded", job.id).single()["recipientIds"].map { it.asText() } shouldBe listOf(me.sub)
        val free = newJob(partner, extra = mapOf("preparerId" to me.sub))
        log(me, free.id, 600) shouldBe 201
        alerts(firm, "work.budget.exceeded", free.id).size shouldBe 0
    }

    @Test
    fun `hours and money alerts are separate lists, so each share alerts once per kind`() {
        val firm = newFirm()
        val partner = partner(firm)
        val me = accountant(firm)
        joined(me)
        setRate(partner, me, 60.0, null)
        val job = newJob(partner, extra = mapOf("preparerId" to me.sub, "budgetHours" to 1) + budget("60.00"))
        log(me, job.id, 60) shouldBe 201
        alerts(firm, "work.budget.exceeded", job.id).size shouldBe 2
        log(me, job.id, 60) shouldBe 201
        alerts(firm, "work.budget.exceeded", job.id).size shouldBe 2
    }

    @Test
    fun `a money budget is above zero and in the currency of the period's year`() {
        val partner = partner(newFirm())
        create("jobs", partner, jobBody(someone(), budget("0"))).status shouldBe 400
        create("jobs", partner, jobBody(someone(), budget("-5.00"))).status shouldBe 400
        val bgn = mapOf("budgetAmount" to mapOf("amount" to "10.00", "currency" to "BGN"))
        create("jobs", partner, jobBody(someone(), bgn)).body!!["errors"][0]["code"].asText() shouldBe "wrong_currency"
        create("jobs", partner, jobBody(someone(), budget("12.50"))).body!!["data"]["budgetAmount"]["amount"].asText() shouldBe "12.50"
    }
}
