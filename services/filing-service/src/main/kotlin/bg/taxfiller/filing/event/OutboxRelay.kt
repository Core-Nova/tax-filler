package bg.taxfiller.filing.event

import bg.taxfiller.filing.repository.OutboxRepository
import bg.taxfiller.messaging.CommandPublisher
import bg.taxfiller.messaging.DeliveryFailure
import bg.taxfiller.messaging.DeliveryFailureReporter
import bg.taxfiller.messaging.DeliveryFailures
import org.slf4j.LoggerFactory
import org.springframework.scheduling.annotation.Scheduled
import org.springframework.transaction.support.TransactionTemplate
import java.time.Clock
import java.time.Duration
import kotlin.math.min

/** How the relay batches, backs off and cleans up. */
data class OutboxSettings(
    val batchSize: Int = 50,
    val baseBackoff: Duration = Duration.ofSeconds(5),
    val maxBackoff: Duration = Duration.ofMinutes(15),
    val retention: Duration = Duration.ofDays(7),
)

/**
 * Publishes unpublished outbox rows to NATS with the row id as the message id, so a row published twice (a crash
 * between publish and mark) is dropped by JetStream's de-duplication. A failed row gets a later `next_attempt_at`
 * (doubling from the base, capped); the batch stops at the first failure, as the broker is most likely away.
 * Logs subjects and counts, never a payload.
 */
class OutboxRelay(
    private val outbox: OutboxRepository,
    private val publisher: CommandPublisher,
    private val tx: TransactionTemplate,
    private val clock: Clock,
    private val settings: OutboxSettings,
    /** OP01c: told once per failed publish and per failed pass, without a payload (as libs/messaging's relay does). */
    private val failures: DeliveryFailureReporter = DeliveryFailures,
) {
    private val log = LoggerFactory.getLogger(OutboxRelay::class.java)

    /** One pass; returns how many rows were published. Never throws, so a scheduler keeps calling it. */
    fun runOnce(): Int =
        try {
            val published = tx.execute { publishDue() } ?: 0
            tx.execute { outbox.purgePublishedBefore(clock.instant().minus(settings.retention)) }
            published
        } catch (e: Exception) {
            failures.failed(e, DeliveryFailure(DeliveryFailure.OUTBOX, OUTBOX_NAME, PASS, 0))
            log.warn("outbox relay pass failed error={}", e.javaClass.simpleName)
            0
        }

    private fun publishDue(): Int {
        var published = 0
        for (row in outbox.claimDue(clock.instant(), settings.batchSize)) {
            try {
                publisher.publish(row.subject, row.id.toString(), row.payload.toByteArray(Charsets.UTF_8))
            } catch (e: Exception) {
                failures.failed(e, DeliveryFailure(DeliveryFailure.OUTBOX, OUTBOX_NAME, row.subject, row.attempts + 1L))
                outbox.markFailed(row.id, row.attempts + 1, clock.instant().plus(backoff(row.attempts)))
                log.warn(
                    "outbox event not published subject={} attempts={} error={}",
                    row.subject,
                    row.attempts + 1,
                    e.javaClass.simpleName,
                )
                break
            }
            outbox.markPublished(row.id, clock.instant())
            published++
        }
        return published
    }

    /** `base * 2^attempts`, never above the cap. */
    fun backoff(attempts: Int): Duration {
        val factor = 1L shl min(attempts, MAX_SHIFT)
        return Duration.ofMillis(min(settings.baseBackoff.toMillis() * factor, settings.maxBackoff.toMillis()))
    }

    private companion object {
        const val MAX_SHIFT = 20
        const val OUTBOX_NAME = "outbox"
        const val PASS = "pass"
    }
}

/** Calls the relay on a timer. Only exists when `taxfiller.filing.outbox.relay-enabled` is true (the default). */
class OutboxScheduler(
    private val relay: OutboxRelay,
) {
    @Scheduled(fixedDelayString = "\${taxfiller.filing.outbox.interval-ms:2000}")
    fun tick() {
        relay.runOnce()
    }
}
