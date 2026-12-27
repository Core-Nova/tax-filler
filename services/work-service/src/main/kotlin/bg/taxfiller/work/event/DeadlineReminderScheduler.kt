package bg.taxfiller.work.event

import bg.taxfiller.work.service.DeadlineReminders
import org.springframework.scheduling.annotation.Scheduled

/** Tells firms about their open deadlines (TX30); only exists when `taxfiller.work.automations.sweep-enabled` is true (one switch for the service's sweeps). */
class DeadlineReminderScheduler(
    private val reminders: DeadlineReminders,
) {
    @Scheduled(fixedDelayString = "\${taxfiller.work.deadline-reminders.interval-ms:900000}")
    fun tick() {
        reminders.sweep()
    }
}
