package bg.taxfiller.work.event

import bg.taxfiller.work.service.RequestReminderService
import org.springframework.scheduling.annotation.Scheduled

/** Reminds clients of open document requests (AF09); only exists when `taxfiller.work.automations.sweep-enabled` is true (one switch for the service's sweeps). */
class RequestReminderScheduler(
    private val reminders: RequestReminderService,
) {
    @Scheduled(fixedDelayString = "\${taxfiller.work.request-reminders.interval-ms:900000}")
    fun tick() {
        reminders.sweep()
    }
}
