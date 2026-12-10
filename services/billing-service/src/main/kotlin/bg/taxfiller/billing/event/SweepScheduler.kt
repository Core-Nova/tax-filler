package bg.taxfiller.billing.event

import bg.taxfiller.billing.service.OverdueSweepService
import org.springframework.scheduling.annotation.Scheduled

/**
 * Runs the overdue sweep on a timer, batch after batch while a batch comes back full. Only exists when
 * `taxfiller.billing.sweep.enabled` is true (the default); tests call the service.
 */
class SweepScheduler(
    private val overdue: OverdueSweepService,
    private val batchSize: Int,
) {
    @Scheduled(fixedDelayString = "\${taxfiller.billing.sweep.interval-ms:3600000}")
    fun tick() {
        while (overdue.runOnce(batchSize) == batchSize) {
            // a full batch: more may be due
        }
    }
}
