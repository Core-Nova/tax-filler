package bg.taxfiller.compliance.event

import bg.taxfiller.compliance.service.IdExpiryService
import bg.taxfiller.compliance.service.RetentionService
import bg.taxfiller.compliance.service.ReviewReminderService
import org.springframework.scheduling.annotation.Scheduled

/**
 * Runs the re-review reminders and the retention sweep on a timer, batch after batch while a batch comes back full,
 * then one batch of identity document expiry alerts (AF33; idempotent, so the next tick takes what is left).
 * Only exists when `taxfiller.compliance.sweep.enabled` is true (the default); tests call the services.
 */
class SweepScheduler(
    private val reminders: ReviewReminderService,
    private val retention: RetentionService,
    private val idExpiry: IdExpiryService,
    private val batchSize: Int,
) {
    @Scheduled(fixedDelayString = "\${taxfiller.compliance.sweep.interval-ms:3600000}")
    fun tick() {
        while (reminders.runOnce(batchSize) == batchSize) {
            // a full batch: more may be due
        }
        while (retention.runOnce(batchSize) == batchSize) {
            // a full batch: more may be past their retention
        }
        idExpiry.runOnce(batchSize)
    }
}
