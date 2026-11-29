package bg.taxfiller.admin.event

import bg.taxfiller.messaging.OutboxRelay
import org.springframework.scheduling.annotation.Scheduled

/** Calls the outbox relay on a timer, so decision records reach the AUDIT stream. */
class AuditOutboxScheduler(
    private val relay: OutboxRelay,
) {
    @Scheduled(fixedDelayString = "\${taxfiller.admin.outbox.interval-ms:2000}")
    fun tick() {
        relay.runOnce()
    }
}
