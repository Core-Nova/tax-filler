package bg.taxfiller.billing.event

import bg.taxfiller.billing.service.DirectDebitSweepService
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

/**
 * Runs the direct-debit sweep (AF40) on its own timer, once per tick (a collection's day is a date, so an hourly pass
 * is soon enough). Exists with the overdue sweep (`taxfiller.billing.sweep.enabled`); tests call the service.
 */
class DebitSweepScheduler(
    private val debits: DirectDebitSweepService,
    private val batchSize: Int,
) {
    @Scheduled(fixedDelayString = "\${taxfiller.billing.direct-debit.interval-ms:3600000}")
    fun tick() {
        debits.runOnce(batchSize)
    }
}
