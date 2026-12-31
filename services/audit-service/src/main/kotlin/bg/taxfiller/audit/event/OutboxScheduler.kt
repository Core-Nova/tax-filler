package bg.taxfiller.audit.event

import bg.taxfiller.messaging.OutboxRelay
import org.springframework.scheduling.annotation.Scheduled

/** Calls the relay on a timer; exists only with NATS on. */
class OutboxScheduler(
    private val relay: OutboxRelay,
) {
    @Scheduled(fixedDelayString = "\${taxfiller.audit.nats.outbox-interval-ms:2000}")
    fun tick() {
        relay.runOnce()
    }
}
