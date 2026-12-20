package bg.taxfiller.work.unit

import bg.taxfiller.work.event.NotifyCommand
import bg.taxfiller.work.event.WorkEventRecorder
import bg.taxfiller.work.model.FeatureFlags
import bg.taxfiller.work.repository.BudgetAlertStore
import bg.taxfiller.work.service.BudgetAlerts
import io.kotest.matchers.shouldBe
import org.junit.jupiter.api.Test
import org.mockito.ArgumentCaptor
import org.mockito.Mockito.mock
import org.mockito.Mockito.never
import org.mockito.Mockito.times
import org.mockito.Mockito.verify
import java.math.BigDecimal
import java.time.Clock
import java.time.Instant
import java.time.ZoneOffset
import java.util.UUID

/** AF36: a job's budget alerts, each share once, the highest on a jump, hours and money apart. */
class BudgetAlertsTest {
    private class MemoryAlerts : BudgetAlertStore {
        val sent = mutableSetOf<Triple<UUID, Int, Boolean>>()

        override fun markSent(
            firmId: UUID,
            jobId: UUID,
            percent: Int,
            at: Instant,
            amount: Boolean,
        ) = sent.add(Triple(jobId, percent, amount))
    }

    private val alerts = MemoryAlerts()
    private val events = mock(WorkEventRecorder::class.java)
    private val clock = Clock.fixed(NOW, ZoneOffset.UTC)
    private val caller = member(UUID.randomUUID().toString(), "accountant")
    private var reportsOn = true
    private val subject = BudgetAlerts(alerts, events, { key, _, _ -> key == FeatureFlags.REPORTS && reportsOn }, listOf(80, 100), clock)
    private val preparer = UUID.randomUUID().toString()
    private val reviewer = UUID.randomUUID().toString()

    private fun job(extra: String = """"budgetHours":10""") =
        aRecord("in_progress", """{"preparerId":"$preparer","reviewerId":"$reviewer",$extra}""")

    private fun sent(times: Int = 1): List<NotifyCommand> {
        val command: ArgumentCaptor<NotifyCommand> = ArgumentCaptor.forClass(NotifyCommand::class.java)
        verify(events, times(times)).notifyRequested(anyK(), command.captureK())
        return command.allValues
    }

    @Test
    fun `below the first share nothing is sent`() {
        subject.check(caller, job(), BigDecimal("7.99"))
        verify(events, never()).notifyRequested(anyK(), anyK())
        alerts.sent shouldBe emptySet()
    }

    @Test
    fun `eighty per cent warns the preparer and the reviewer`() {
        val job = job()
        subject.check(caller, job, BigDecimal("8.00"))
        val command = sent().single()
        command.eventKey shouldBe "work.budget.warning"
        command.recipientAudience shouldBe "member"
        command.recipientIds shouldBe listOf(preparer, reviewer)
        command.refs shouldBe mapOf("jobId" to job.id.toString(), "percent" to "80")
    }

    @Test
    fun `the alert carries ids and the share, never an hour figure`() {
        subject.check(caller, job(), BigDecimal("9.5"))
        sent().single().refs.keys shouldBe setOf("jobId", "percent")
    }

    @Test
    fun `a hundred per cent is exceeded`() {
        subject.check(caller, job(), BigDecimal("10"))
        sent().single().eventKey shouldBe "work.budget.exceeded"
        sent().single().recipientAudience shouldBe "member"
    }

    @Test
    fun `a jump past both shares sends one alert for the highest`() {
        subject.check(caller, job(), BigDecimal("12"))
        val command = sent().single()
        command.refs["percent"] shouldBe "100"
        alerts.sent.map { it.second }.toSet() shouldBe setOf(80, 100)
    }

    @Test
    fun `each share alerts once per job however many entries follow`() {
        val job = job()
        subject.check(caller, job, BigDecimal("8"))
        subject.check(caller, job, BigDecimal("8.5"))
        subject.check(caller, job, BigDecimal("9"))
        sent(1)
        subject.check(caller, job, BigDecimal("10"))
        sent(2).map { it.eventKey } shouldBe listOf("work.budget.warning", "work.budget.exceeded")
    }

    @Test
    fun `another job alerts on its own`() {
        subject.check(caller, job(), BigDecimal("8"))
        subject.check(caller, job(), BigDecimal("8"))
        sent(2)
    }

    @Test
    fun `a job with no budget or a zero budget never alerts`() {
        subject.check(caller, job(""""title":"x""""), BigDecimal("100"))
        subject.check(caller, job(""""budgetHours":0"""), BigDecimal("100"))
        subject.check(caller, job(""""budgetHours":-5"""), BigDecimal("100"))
        verify(events, never()).notifyRequested(anyK(), anyK())
    }

    @Test
    fun `with the reports flag off nothing is sent or remembered`() {
        reportsOn = false
        subject.check(caller, job(), BigDecimal("50"))
        verify(events, never()).notifyRequested(anyK(), anyK())
        alerts.sent shouldBe emptySet()
    }

    @Test
    fun `a job nobody works on is marked but nobody is told`() {
        val job = aRecord("waiting", """{"budgetHours":10}""")
        subject.check(caller, job, BigDecimal("9"))
        verify(events, never()).notifyRequested(anyK(), anyK())
        alerts.sent.size shouldBe 1
    }

    @Test
    fun `a preparer who is also the reviewer is told once`() {
        val job = aRecord("in_progress", """{"preparerId":"$preparer","reviewerId":"$preparer","budgetHours":10}""")
        subject.check(caller, job, BigDecimal("8"))
        sent().single().recipientIds shouldBe listOf(preparer)
    }

    @Test
    fun `the money budget alerts against the priced time`() {
        val job = job(""""budgetAmount":{"amount":"500.00","currency":"EUR"}""")
        subject.checkValue(caller, job, BigDecimal("399.99"))
        verify(events, never()).notifyRequested(anyK(), anyK())
        subject.checkValue(caller, job, BigDecimal("400.00"))
        sent().single().refs["percent"] shouldBe "80"
    }

    @Test
    fun `hours and money keep their own lists`() {
        val job = job(""""budgetHours":10,"budgetAmount":{"amount":"100","currency":"EUR"}""")
        subject.check(caller, job, BigDecimal("8"))
        subject.checkValue(caller, job, BigDecimal("80"))
        sent(2)
        alerts.sent shouldBe setOf(Triple(job.id, 80, false), Triple(job.id, 80, true))
    }

    @Test
    fun `a money budget is read as currency and amount`() {
        BudgetAlerts.budgetAmountOf(job(""""budgetAmount":{"amount":"12.50","currency":"EUR"}""")) shouldBe ("EUR" to BigDecimal("12.50"))
        BudgetAlerts.budgetAmountOf(job()) shouldBe null
        BudgetAlerts.budgetAmountOf(job(""""budgetAmount":"x"""")) shouldBe null
        BudgetAlerts.budgetAmountOf(job(""""budgetAmount":{"amount":"abc","currency":"EUR"}""")) shouldBe null
    }

    @Test
    fun `decimal hours compare exactly and not as floating point`() {
        val job = job(""""budgetHours":0.3""")
        subject.check(caller, job, BigDecimal("0.24"))
        sent().single().refs["percent"] shouldBe "80"
    }
}
