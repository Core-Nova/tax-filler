package bg.taxfiller.notification.event

import bg.taxfiller.messaging.ConsumerRunner
import bg.taxfiller.messaging.Event
import bg.taxfiller.notification.mapper.TextMessageMapper
import bg.taxfiller.notification.service.TextCommandService
import org.slf4j.LoggerFactory
import org.springframework.context.SmartLifecycle

/** Reads `notify.sms.requested` (AF21) and hands it to the service. A malformed command is dropped (acknowledged). */
class TextRequestedListener(
    private val mapper: TextMessageMapper,
    private val service: TextCommandService,
) {
    private val log = LoggerFactory.getLogger(TextRequestedListener::class.java)

    fun onEvent(event: Event) {
        val command = mapper.command(event.data)
        if (command == null) {
            log.warn("dropped a malformed text command deliveries={}", event.deliveries)
            return
        }
        service.handle(command)
    }
}

/** The durable consumer `notification-sms-requested` on NOTIFY; started and stopped with the context. */
class TextRequestedConsumer(
    private val runner: ConsumerRunner,
) : SmartLifecycle {
    override fun start() {
        runner.start()
    }

    override fun stop() = runner.close()

    override fun isRunning(): Boolean = runner.running
}
