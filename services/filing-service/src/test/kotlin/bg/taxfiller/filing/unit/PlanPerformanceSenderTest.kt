package bg.taxfiller.filing.unit

import bg.taxfiller.filing.model.CaseStatus
import bg.taxfiller.filing.model.FeatureFlags
import bg.taxfiller.filing.model.PlanPerformanceDue
import bg.taxfiller.filing.model.PlanPerformanceRecorder
import bg.taxfiller.filing.model.PlanPerformanceSettings
import bg.taxfiller.filing.model.PlanPerformanceUnavailableException
import bg.taxfiller.filing.model.PreparedReturn
import bg.taxfiller.filing.repository.PlanPerformanceDueRepository
import bg.taxfiller.filing.service.FlaggedPreparedReturns
import bg.taxfiller.filing.service.PlanPerformanceSender
import bg.taxfiller.messaging.DeliveryFailure
import bg.taxfiller.messaging.DeliveryFailureReporter
import io.kotest.matchers.collections.shouldBeEmpty
import io.kotest.matchers.shouldBe
import org.junit.jupiter.api.Test
import java.time.Clock
import java.time.Duration
import java.time.Instant
import java.time.ZoneOffset
import java.util.UUID

/** V40: the record of prepared returns behind its flag, and the sender's answers, retries and giving up. Random ids only. */
class PlanPerformanceSenderTest {
    private val now = Instant.parse("2027-03-01T09:00:00Z")

    /** `plan_performance_due` in memory: one row per case; closed rows keep their outcome. */
    private class MemoryDue : PlanPerformanceDueRepository {
        val rows = linkedMapOf<UUID, PlanPerformanceDue>()
        val next = mutableMapOf<UUID, Instant>()
        val outcomes = mutableMapOf<UUID, String>()

        override fun upsert(
            caseId: UUID,
            prepared: PreparedReturn,
        ) {
            rows[caseId] = PlanPerformanceDue(caseId, prepared, 0)
            next[caseId] = prepared.preparedAt
            outcomes.remove(caseId)
        }

        override fun claimDue(
            now: Instant,
            leaseUntil: Instant,
            limit: Int,
        ): List<PlanPerformanceDue> =
            rows.values
                .filter { it.caseId !in outcomes && !next.getValue(it.caseId).isAfter(now) }
                .take(limit)
                .onEach { next[it.caseId] = leaseUntil }

        override fun markDone(
            due: PlanPerformanceDue,
            at: Instant,
            outcome: String,
        ) {
            outcomes[due.caseId] = outcome
        }

        override fun markFailed(
            due: PlanPerformanceDue,
            nextAttemptAt: Instant,
        ) {
            rows[due.caseId] = due.copy(attempts = due.attempts + 1)
            next[due.caseId] = nextAttemptAt
        }

        override fun purgeDoneBefore(cutoff: Instant): Int = 0
    }

    private class ScriptedBilling(
        var failure: PlanPerformanceUnavailableException? = null,
    ) : PlanPerformanceRecorder {
        val sent = mutableListOf<PreparedReturn>()

        override fun markPerformed(
            accountId: UUID,
            purchaseId: UUID,
        ): Boolean = error("not used by the sender")

        override fun markCovering(prepared: PreparedReturn): Int {
            sent.add(prepared)
            failure?.let { throw it }
            return 0
        }
    }

    private val reported = mutableListOf<DeliveryFailure>()
    private val reporter = DeliveryFailureReporter { _, failure -> reported.add(failure) }

    private fun prepared(account: UUID = UUID.randomUUID()) = PreparedReturn(account, 2026, "BG", now)

    private fun sender(
        due: MemoryDue,
        billing: ScriptedBilling,
        at: Instant = now,
        maxAttempts: Int = 72,
    ) = PlanPerformanceSender(
        due,
        billing,
        Clock.fixed(at, ZoneOffset.UTC),
        PlanPerformanceSettings(baseBackoffSeconds = 30, maxBackoffSeconds = 3600, maxAttempts = maxAttempts),
        reporter,
    )

    private class Flags(
        private val on: Boolean,
    ) : FeatureFlags {
        val asked = mutableListOf<Pair<String, String?>>()

        override fun enabled(
            key: String,
            subject: String?,
        ): Boolean {
            asked.add(key to subject)
            return on
        }
    }

    @Test
    fun `with the flag off nothing is recorded, with it on the case's taxpayer is the account`() {
        val due = MemoryDue()
        val case = aCase(status = CaseStatus.READY_FOR_REVIEW)
        val off = Flags(false)
        FlaggedPreparedReturns(off, due).prepared(case, now)
        due.rows.size shouldBe 0
        off.asked shouldBe listOf(FeatureFlags.PLAN_PERFORMANCE to case.taxpayerId.toString())

        FlaggedPreparedReturns(Flags(true), due).prepared(case, now.plusNanos(1))
        val row = due.rows.getValue(case.id)
        row.prepared shouldBe PreparedReturn(case.taxpayerId, case.taxYear, case.country, now)
    }

    @Test
    fun `an answer closes the row as sent, and nothing more is sent`() {
        val due = MemoryDue().apply { upsert(UUID.randomUUID(), prepared()) }
        val billing = ScriptedBilling()
        sender(due, billing).runOnce() shouldBe 1
        due.outcomes.values.single() shouldBe PlanPerformanceSender.OUTCOME_SENT
        sender(due, billing, now.plus(Duration.ofDays(1))).runOnce() shouldBe 0
        billing.sent.size shouldBe 1
        reported.shouldBeEmpty()
    }

    @Test
    fun `billing down is retried with a growing wait, the pass stops, and the failure is reported without data`() {
        val due = MemoryDue()
        val first = UUID.randomUUID()
        due.upsert(first, prepared())
        due.upsert(UUID.randomUUID(), prepared())
        val billing = ScriptedBilling(PlanPerformanceUnavailableException("billing_ResourceAccessException"))
        sender(due, billing).runOnce() shouldBe 0
        billing.sent.size shouldBe 1
        due.rows.getValue(first).attempts shouldBe 1
        due.next.getValue(first) shouldBe now.plusSeconds(30)
        reported.single().subject shouldBe "retry"
        sender(due, billing).backoff(3) shouldBe Duration.ofSeconds(240)
        sender(due, billing).backoff(30) shouldBe Duration.ofSeconds(3600)

        billing.failure = null
        sender(due, billing, now.plus(Duration.ofMinutes(3))).runOnce() shouldBe 2
        due.outcomes.values.toSet() shouldBe setOf(PlanPerformanceSender.OUTCOME_SENT)
    }

    @Test
    fun `an answer billing will not change closes the row as not taken, without an error report`() {
        val due = MemoryDue().apply { upsert(UUID.randomUUID(), prepared()) }
        val billing = ScriptedBilling(PlanPerformanceUnavailableException("billing_404", retryable = false))
        sender(due, billing).runOnce() shouldBe 1
        due.outcomes.values.single() shouldBe PlanPerformanceSender.OUTCOME_NOT_TAKEN
        reported.shouldBeEmpty()
    }

    @Test
    fun `after the last attempt the row is given up and reported`() {
        val due = MemoryDue().apply { upsert(UUID.randomUUID(), prepared()) }
        val billing = ScriptedBilling(PlanPerformanceUnavailableException("no_service_client"))
        sender(due, billing, maxAttempts = 2).runOnce()
        sender(due, billing, now.plus(Duration.ofHours(1)), maxAttempts = 2).runOnce()
        due.outcomes.values.single() shouldBe PlanPerformanceSender.OUTCOME_GAVE_UP
        reported.map { it.subject } shouldBe listOf("retry", PlanPerformanceSender.OUTCOME_GAVE_UP)
    }
}
