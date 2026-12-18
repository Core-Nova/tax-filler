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

/** Takes raw mail from Mailpit on a timer (AF14, development). Only exists when `taxfiller.conversation.firm-mail.mailpit-poll-enabled` is true. */
class InboundMailPollScheduler(
    private val poller: bg.taxfiller.conversation.service.InboundMailPoller,
    private val batchSize: Int,
) {
    @Scheduled(fixedDelayString = "\${taxfiller.conversation.firm-mail.poll-interval-ms:15000}")
    fun tick() {
        poller.pollOnce(batchSize)
    }
}
