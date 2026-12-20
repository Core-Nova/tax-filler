package bg.taxfiller.notification.event

import bg.taxfiller.messaging.ConsumerRunner
import bg.taxfiller.messaging.Event
import bg.taxfiller.notification.model.NoticeCommand
import bg.taxfiller.notification.service.DeliveryService
import bg.taxfiller.notification.service.DigestService
import bg.taxfiller.notification.service.NoticeRequestService
import bg.taxfiller.notification.service.PushReceiptService
import com.fasterxml.jackson.databind.JsonNode
import com.fasterxml.jackson.databind.ObjectMapper
import org.slf4j.LoggerFactory
import org.springframework.context.SmartLifecycle
import org.springframework.scheduling.annotation.Scheduled
import java.util.UUID

/**
 * Reads `notify.requested` (tolerant: unknown fields and a newer `schemaVersion` are ignored; `recipientAudience` is
 * optional, V27), plans the deliveries
 * and sends what is due at once. A malformed command is dropped (acknowledged); a database error throws so the
 * queue redelivers, which the delivery records make harmless.
 */
class NotifyRequestedListener(
    private val json: ObjectMapper,
    private val requests: NoticeRequestService,
    private val deliveries: DeliveryService,
) {
    private val log = LoggerFactory.getLogger(NotifyRequestedListener::class.java)

    fun onEvent(event: Event) {
        val command = runCatching { parse(json.readTree(event.data)) }.getOrNull()
        if (command == null) {
            log.warn("dropped a malformed notify.requested command deliveries={}", event.deliveries)
            return
        }
        if (requests.handle(command) > 0) deliveries.runDue()
    }

    private fun parse(node: JsonNode): NoticeCommand =
        NoticeCommand(
            eventId = UUID.fromString(node.required("eventId").asText()),
            firmId = UUID.fromString(node.required("firmId").asText()),
            eventKey = node.required("eventKey").asText(),
            recipientIds = node.required("recipientIds").map { it.asText() },
            refs = node.path("refs").properties().associate { (k, v) -> k to v.asText() },
            recipientAudience = node.path("recipientAudience").takeIf { it.isTextual }?.asText(),
        )
}

/** The durable consumer of `notify.requested` on the NOTIFY stream while the application is up. */
class NotifyRequestedConsumer(
    private val runner: ConsumerRunner,
) : SmartLifecycle {
    override fun start() {
        runner.start()
    }

    override fun stop() = runner.close()

    override fun isRunning(): Boolean = runner.running
}

/** Sends deliveries that became due (quiet hours over, retry time reached) on a timer. */
class DeliveryScheduler(
    private val deliveries: DeliveryService,
) {
    @Scheduled(fixedDelayString = "\${taxfiller.notification.delivery.interval-ms:5000}")
    fun tick() {
        deliveries.runDue()
    }
}

/** Reads the receipts of accepted pushes (O06) every few minutes; the service does nothing while `notifications.push` is off. */
class PushReceiptScheduler(
    private val receipts: PushReceiptService,
) {
    private val log = LoggerFactory.getLogger(PushReceiptScheduler::class.java)

    @Scheduled(fixedDelayString = "\${taxfiller.notification.push-receipts.interval-ms:300000}")
    fun tick() {
        try {
            receipts.runDue()
        } catch (e: Exception) {
            log.warn("push receipt sweep failed error={}", e.javaClass.simpleName)
        }
    }
}

/** Sends the daily digests that became due (AF20); the sweep claims each account's day, so every replica may run it. */
class DigestScheduler(
    private val digests: DigestService,
) {
    private val log = LoggerFactory.getLogger(DigestScheduler::class.java)

    @Scheduled(fixedDelayString = "\${taxfiller.notification.digest.interval-ms:60000}")
    fun tick() {
        try {
            digests.runDue()
        } catch (e: Exception) {
            log.warn("digest sweep failed error={}", e.javaClass.simpleName)
        }
    }
}
