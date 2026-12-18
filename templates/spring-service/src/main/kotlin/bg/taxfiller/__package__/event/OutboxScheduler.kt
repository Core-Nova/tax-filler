package bg.taxfiller.__package__.event

import bg.taxfiller.messaging.OutboxRelay
import org.springframework.scheduling.annotation.Scheduled

/** Calls the relay on a timer. Only exists when `taxfiller.__short__.outbox.relay-enabled` is true (the default). */
class OutboxScheduler(
    private val relay: OutboxRelay,
) {
    @Scheduled(fixedDelayString = "\${taxfiller.__short__.outbox.interval-ms:2000}")
    fun tick() {
        relay.runOnce()
    }
}
