package bg.taxfiller.records.erasure

import bg.taxfiller.messaging.FirmErasureAnswered
import bg.taxfiller.messaging.FirmErasureCompleted
import bg.taxfiller.messaging.FirmErasureEvents
import bg.taxfiller.messaging.KeptRecords
import bg.taxfiller.messaging.OutboxWriter
import bg.taxfiller.records.FirmScope
import com.fasterxml.jackson.databind.ObjectMapper
import org.slf4j.LoggerFactory
import org.springframework.transaction.support.TransactionTemplate
import java.time.Clock
import java.time.Duration
import java.time.Instant
import java.util.UUID

/** What a service itself knows about a deletion. Called with the firm bound for row-level security. */
interface ErasurePolicy {
    /** Codes of what stands against deleting [scope] now ([ErasureReasons]); empty when nothing does. */
    fun reasonsAgainst(scope: ErasureScope): List<String>

    /** Called once, just before the mark: the last moment at which something of [scope] can still be written. */
    fun beforeMark(scope: ErasureScope) = Unit

    /** Called once, in the transaction of the mark and after it. [workspaceTaxpayers]: `FirmDeleted.taxpayerIds`. */
    fun afterMark(
        scope: ErasureScope,
        workspaceTaxpayers: List<UUID>,
    ) = Unit

    /**
     * Deletes at most about [limit] records that a plan cannot (each is announced, or has a key to destroy), before the plan's tables;
     * in a transaction of its own, called again until it answers nothing. The rows deleted, per table.
     */
    fun deleteByHand(
        scope: ErasureScope,
        limit: Int,
    ): Map<String, Int> = emptyMap()

    /** What stays after [scope] was deleted, as codes and counts; asked once everything else is gone. */
    fun kept(scope: ErasureScope): List<KeptRecords> = emptyList()

    companion object {
        /** Nothing in the service's data can stand against a deletion, and nothing stays. */
        val NOTHING_AGAINST =
            object : ErasurePolicy {
                override fun reasonsAgainst(scope: ErasureScope): List<String> = emptyList()
            }
    }
}

/** The codes a service answers with (contract `erasureReason`). A code, never a text or an identifier. */
object ErasureReasons {
    /** The records' retention period is still running while the firm is a customer. */
    const val RETENTION_RUNNING = "retention_running"

    /** The firm still works for the client group. */
    const val CLIENT_ACTIVE = "client_active"
    const val LEGAL_HOLD = "legal_hold"
    const val AML_RETENTION_RUNNING = "aml_retention_running"
    const val REFUND_OWED = "refund_owed"
    const val PAYMENT_IN_PROGRESS = "payment_in_progress"
    const val CLIENT_UNKNOWN = "client_unknown"
}

/** Size and pace: a batch is one transaction; one pass deletes at most [batchesPerPass] of them, then lets others in. */
data class ErasurePace(
    val batchSize: Int = 500,
    val batchesPerPass: Int = 200,
    val lease: Duration = Duration.ofMinutes(5),
    val firstRetry: Duration = Duration.ofMinutes(1),
    val lastRetry: Duration = Duration.ofHours(1),
    /** How often what stayed is counted again, so that identity hears when its period is over. */
    val recount: Duration = Duration.ofDays(1),
) {
    fun retryAfter(attempts: Int): Duration = minOf(firstRetry.multipliedBy(1L shl attempts.coerceIn(1, MAX_DOUBLINGS) - 1), lastRetry)

    private companion object {
        const val MAX_DOUBLINGS = 10
    }
}

/** What the deletion is run with, one per service. */
data class ErasureParts(
    val runs: ErasureRuns,
    val tx: TransactionTemplate,
    val firms: FirmScope,
    val outbox: OutboxWriter,
    val json: ObjectMapper,
    val clock: Clock,
)

/**
 * A service's side of the deletion of a firm or a client group (V48, ADR 0007): answers identity's question, sets the mark
 * when the deletion is announced, deletes in batches and confirms. Every step can be repeated: a second announcement of a
 * finished deletion only confirms again, and one that was cut off goes on where it stopped.
 */
class ScopeErasureService(
    private val service: String,
    private val plan: ErasurePlan,
    private val policy: ErasurePolicy,
    private val parts: ErasureParts,
    private val pace: ErasurePace = ErasurePace(),
) {
    private val log = LoggerFactory.getLogger(ScopeErasureService::class.java)

    /** identity asks whether [scope] may be deleted. A deletion that already began has nothing against it. */
    fun asked(
        scope: ErasureScope,
        round: Int,
    ) {
        inFirm(scope.firmId) {
            val reasons = if (parts.runs.find(scope.requestId) == null) policy.reasonsAgainst(scope) else emptyList()
            answer(scope, round, reasons)
        }
    }

    /**
     * identity announced the deletion. What stands against it is looked at once more under the lock of the firm; if there
     * is something, nothing is deleted and identity hears why.
     */
    fun announced(
        scope: ErasureScope,
        round: Int,
        workspaceTaxpayers: List<UUID> = emptyList(),
    ) {
        inFirm(scope.firmId) {
            parts.runs.lockFirm(scope.firmId)
            val run = parts.runs.find(scope.requestId)
            when {
                run == null -> begin(scope, round, workspaceTaxpayers)
                run.scope != scope -> log.error("deletion ignored, the request names another scope request={}", scope.requestId)
                run.completedAt != null -> confirm(run, run.kept)
                else -> log.info("deletion under way request={}", scope.requestId)
            }
        }
    }

    private fun begin(
        scope: ErasureScope,
        round: Int,
        workspaceTaxpayers: List<UUID>,
    ) {
        val reasons = policy.reasonsAgainst(scope)
        if (reasons.isEmpty()) {
            policy.beforeMark(scope)
            parts.runs.record(scope, parts.clock.instant())
            policy.afterMark(scope, workspaceTaxpayers)
            log.info("deletion recorded request={} client={}", scope.requestId, scope.clientId != null)
        } else {
            answer(scope, round, reasons)
            log.warn("deletion refused request={} reasons={}", scope.requestId, reasons)
        }
    }

    /** Works on the deletions that are due until none is, or until one pass did its share. True when it did something. */
    @Suppress("TooGenericExceptionCaught") // whatever goes wrong with one deletion, it is tried again later and seen
    fun runDue(): Boolean {
        val now = parts.clock.instant()
        val run = parts.tx.execute { parts.runs.claimDue(now, now.plus(pace.lease)) } ?: return recountKept(now)
        try {
            if (deleteAll(run)) finish(run) else postpone(run, now, null)
        } catch (e: Exception) {
            log.error("deletion failed request={} attempts={} error={}", run.scope.requestId, run.attempts, e.javaClass.simpleName)
            postpone(run, now.plus(pace.retryAfter(run.attempts)), e.javaClass.simpleName)
        }
        return true
    }

    /** One finished deletion that kept something: when that changed, identity is told. True when there was one to look at. */
    private fun recountKept(now: Instant): Boolean {
        val run = parts.tx.execute { parts.runs.claimKept(now, now.plus(pace.recount)) } ?: return false
        inFirm(run.scope.firmId) {
            val kept = policy.kept(run.scope)
            if (kept != run.kept) {
                parts.runs.keep(run.scope.requestId, kept)
                confirm(run, kept)
            }
        }
        return true
    }

    /** Deletes table by table; false when the share of this pass was used up before the end. */
    private fun deleteAll(run: ErasureRun): Boolean {
        var used = 0
        while (deleteByHand(run)) {
            if (++used >= pace.batchesPerPass) return false
        }
        for (rule in plan.erased) {
            do {
                val rows = deleteBatch(run, rule)
                if (rows > 0 && ++used >= pace.batchesPerPass) return false
            } while (rows >= pace.batchSize)
        }
        return true
    }

    /** One batch of what the policy deletes itself; false when it has nothing left. */
    private fun deleteByHand(run: ErasureRun): Boolean =
        inFirm(run.scope.firmId) {
            parts.runs.allowErasure()
            val deleted = policy.deleteByHand(run.scope, pace.batchSize).filterValues { it > 0 }
            deleted.forEach { (table, rows) -> parts.runs.count(run, table, rows, parts.clock.instant().plus(pace.lease)) }
            deleted.isNotEmpty()
        }

    private fun deleteBatch(
        run: ErasureRun,
        rule: Erased,
    ): Int =
        inFirm(run.scope.firmId) {
            parts.runs.allowErasure()
            val rows = parts.runs.deleteBatch(run, rule, pace.batchSize)
            if (rows > 0) parts.runs.count(run, rule.table, rows, parts.clock.instant().plus(pace.lease))
            rows
        }

    /** The last step, in one transaction: nothing is left, what stays is counted, and the confirmation is written. */
    private fun finish(run: ErasureRun) {
        inFirm(run.scope.firmId) {
            parts.runs.allowErasure()
            plan.rewritten.forEach { parts.runs.rewrite(run, it) }
            val left = plan.erased.filter { parts.runs.remaining(run, it) > 0 }.map { it.table }
            check(left.isEmpty()) { "rows left in $left" }
            val kept = policy.kept(run.scope)
            val now = parts.clock.instant()
            parts.runs.complete(run.scope.requestId, kept, now, now.plus(pace.recount))
            confirm(checkNotNull(parts.runs.find(run.scope.requestId)), kept)
        }
        log.info("deletion completed request={}", run.scope.requestId)
    }

    private fun postpone(
        run: ErasureRun,
        at: Instant,
        error: String?,
    ) {
        parts.tx.executeWithoutResult { parts.runs.postpone(run.scope.requestId, at, error) }
    }

    private fun answer(
        scope: ErasureScope,
        round: Int,
        reasons: List<String>,
    ) {
        val id = UUID.randomUUID()
        val now = parts.clock.instant()
        val payload = FirmErasureAnswered(id, now, scope.firmId, scope.requestId, scope.clientId, service, round, reasons)
        parts.outbox.add(id, FirmErasureEvents.ANSWERED, parts.json.writeValueAsString(payload), now)
    }

    private fun confirm(
        run: ErasureRun,
        kept: List<KeptRecords>,
    ) {
        val id = UUID.randomUUID()
        val now = parts.clock.instant()
        val scope = run.scope
        val payload =
            FirmErasureCompleted(id, now, scope.firmId, scope.requestId, scope.clientId, service, run.deleted.toSortedMap(), kept)
        parts.outbox.add(id, FirmErasureEvents.COMPLETED, parts.json.writeValueAsString(payload), now)
    }

    private fun <T : Any> inFirm(
        firmId: UUID,
        work: () -> T,
    ): T =
        checkNotNull(
            parts.tx.execute {
                parts.firms.bind(firmId)
                work()
            },
        )
}
