package bg.taxfiller.billing.event

import bg.taxfiller.messaging.OutboxRelay
import org.springframework.scheduling.annotation.Scheduled

/** Calls the relay on a timer. Only exists when `taxfiller.billing.outbox.relay-enabled` is true (the default). */
class OutboxScheduler(
    private val relay: OutboxRelay,
) {
    @Scheduled(fixedDelayString = "\${taxfiller.billing.outbox.interval-ms:2000}")
    fun tick() {
        relay.runOnce()
    }
}
