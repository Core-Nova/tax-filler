package bg.taxfiller.notification.event

import bg.taxfiller.messaging.ConsumerRunner
import bg.taxfiller.messaging.Event
import bg.taxfiller.notification.mapper.AccountEventMapper
import bg.taxfiller.notification.model.AccountEventKind
import bg.taxfiller.notification.service.AccountNoticeService
import com.fasterxml.jackson.databind.ObjectMapper
import org.slf4j.LoggerFactory
import org.springframework.context.SmartLifecycle

/**
 * Reads the events that tell a person about their own account (O05; tolerant: unknown fields and a newer
 * `schemaVersion` are ignored) and hands the notices to [AccountNoticeService]. A malformed payload, or one without the
 * ids it needs, is dropped (acknowledged); a database error throws so the queue redelivers, which the delivery records
 * make harmless.
 */
class AccountEventListener(
    private val json: ObjectMapper,
    private val mapper: AccountEventMapper,
    private val service: AccountNoticeService,
) {
    private val log = LoggerFactory.getLogger(AccountEventListener::class.java)

    fun onEvent(
        kind: AccountEventKind,
        event: Event,
    ) {
        val notices = runCatching { mapper.notices(kind, json.readTree(event.data)) }.getOrNull().orEmpty()
        if (notices.isEmpty()) {
            log.info("account event without a notice kind={} deliveries={}", kind.subject, event.deliveries)
            return
        }
        service.handle(notices)
    }
}

/** The durable consumers of the account events while the application is up. */
class AccountEventConsumers(
    private val runners: List<ConsumerRunner>,
) : SmartLifecycle {
    override fun start() {
        runners.forEach { it.start() }
    }

    override fun stop() = runners.forEach { it.close() }

    override fun isRunning(): Boolean = runners.any { it.running }
}
