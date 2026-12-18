package bg.taxfiller.notification.event

import bg.taxfiller.messaging.CalendarInviteRequested
import bg.taxfiller.messaging.ConsumerRunner
import bg.taxfiller.messaging.Event
import bg.taxfiller.notification.service.CalendarInviteService
import com.fasterxml.jackson.databind.ObjectMapper
import org.slf4j.LoggerFactory
import org.springframework.context.SmartLifecycle

/**
 * Reads `notify.calendar_invite.requested` (tolerant: unknown fields and a newer `schemaVersion` are ignored) and hands
 * it to [CalendarInviteService]. A command that is not valid JSON of its shape is dropped (acknowledged); a failure to
 * ask identity-service or to send throws, so the queue redelivers. Nothing of the command is logged.
 */
class CalendarInviteListener(
    private val json: ObjectMapper,
    private val service: CalendarInviteService,
) {
    private val log = LoggerFactory.getLogger(CalendarInviteListener::class.java)

    fun onEvent(event: Event) {
        val command = runCatching { json.readValue(event.data, CalendarInviteRequested::class.java) }.getOrNull()
        if (command == null) {
            log.warn("dropped a malformed calendar invite command deliveries={}", event.deliveries)
            return
        }
        service.handle(command)
    }
}

/** The durable consumer of `notify.calendar_invite.requested` on the NOTIFY stream while the application is up. */
class CalendarInviteConsumer(
    private val runner: ConsumerRunner,
) : SmartLifecycle {
    override fun start() {
        runner.start()
    }

    override fun stop() = runner.close()

    override fun isRunning(): Boolean = runner.running
}
