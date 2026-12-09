package bg.taxfiller.conversation.event

import bg.taxfiller.conversation.service.MailSendService
import bg.taxfiller.conversation.service.SnoozeSweepService
import bg.taxfiller.messaging.OutboxRelay
import org.springframework.scheduling.annotation.Scheduled

/** Calls the relay on a timer. Only exists when `taxfiller.conversation.outbox.relay-enabled` is true (the default). */
class OutboxScheduler(
    private val relay: OutboxRelay,
) {
    @Scheduled(fixedDelayString = "\${taxfiller.conversation.outbox.interval-ms:2000}")
    fun tick() {
        relay.runOnce()
    }
}

/** Wakes snoozed triage items on a timer. Only exists when `taxfiller.conversation.snooze.sweep-enabled` is true (the default). */
class SnoozeScheduler(
    private val sweep: SnoozeSweepService,
    private val batchSize: Int,
) {
    @Scheduled(fixedDelayString = "\${taxfiller.conversation.snooze.interval-ms:60000}")
    fun tick() {
        sweep.runOnce(batchSize)
    }
}

/** Sends scheduled mail whose time has come. Only exists when `taxfiller.conversation.mail.schedule-enabled` is true (the default). */
class MailScheduleScheduler(
    private val sending: MailSendService,
    private val batchSize: Int,
) {
    @Scheduled(fixedDelayString = "\${taxfiller.conversation.mail.interval-ms:60000}")
    fun tick() {
        sending.runSchedule(batchSize)
    }
}
