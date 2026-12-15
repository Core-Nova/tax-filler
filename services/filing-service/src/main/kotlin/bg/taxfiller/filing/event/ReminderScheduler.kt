package bg.taxfiller.filing.event

import bg.taxfiller.filing.service.DeadlineReminderService
import bg.taxfiller.filing.service.ReminderService
import org.slf4j.LoggerFactory
import org.springframework.scheduling.annotation.Scheduled

/** Runs the unfinished-return sweep on a timer; a failed pass is logged by kind and tried again at the next tick. */
class ReminderScheduler(
    private val reminders: ReminderService,
    private val deadlineReminders: DeadlineReminderService,
) {
    private val log = LoggerFactory.getLogger(ReminderScheduler::class.java)

    @Scheduled(
        initialDelayString = "\${taxfiller.filing.reminders.sweep-interval-ms:3600000}",
        fixedDelayString = "\${taxfiller.filing.reminders.sweep-interval-ms:3600000}",
    )
    fun tick() {
        try {
            reminders.sweepUnfinished()
        } catch (e: Exception) {
            log.warn("reminder sweep failed error={}", e.javaClass.simpleName)
        }
        try {
            deadlineReminders.sweepDeadlines()
        } catch (e: Exception) {
            log.warn("deadline reminder sweep failed error={}", e.javaClass.simpleName)
        }
    }
}
