package bg.taxfiller.work.event

import bg.taxfiller.work.service.MeetingReminderService
import org.springframework.scheduling.annotation.Scheduled

/** Sends the due meeting reminders (AF16); only exists when `taxfiller.work.automations.sweep-enabled` is true (one switch for the service's sweeps). */
class MeetingReminderScheduler(
    private val reminders: MeetingReminderService,
) {
    @Scheduled(fixedDelayString = "\${taxfiller.work.calendar.reminder-interval-ms:60000}")
    fun tick() {
        reminders.sweep()
    }
}
