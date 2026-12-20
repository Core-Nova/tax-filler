package bg.taxfiller.notification.event

import bg.taxfiller.messaging.ConsumerRunner
import bg.taxfiller.messaging.Event
import bg.taxfiller.notification.model.DraftExpiryMail
import bg.taxfiller.notification.service.DraftExpiryMailService
import com.fasterxml.jackson.databind.JsonNode
import com.fasterxml.jackson.databind.ObjectMapper
import org.slf4j.LoggerFactory
import org.springframework.context.SmartLifecycle
import java.time.LocalDate
import java.util.UUID

/**
 * Reads filing-service's `case.draft_expiring` (V17; tolerant: unknown fields and a newer `schemaVersion` are ignored)
 * and hands it to [DraftExpiryMailService]. A malformed event is dropped (acknowledged); a failure to ask identity-service
 * or to send throws, so the queue redelivers.
 */
class DraftExpiryMailListener(
    private val json: ObjectMapper,
    private val service: DraftExpiryMailService,
) {
    private val log = LoggerFactory.getLogger(DraftExpiryMailListener::class.java)

    fun onEvent(event: Event) {
        val mail = runCatching { parse(json.readTree(event.data)) }.getOrNull()
        if (mail == null) {
            log.warn("dropped a malformed draft expiry event deliveries={}", event.deliveries)
            return
        }
        service.handle(mail)
    }

    private fun parse(node: JsonNode): DraftExpiryMail =
        DraftExpiryMail(
            eventId = uuid(node, "eventId"),
            caseId = uuid(node, "caseId"),
            taxpayerId = uuid(node, "taxpayerId"),
            deleteOn = LocalDate.parse(node.required("deleteOn").asText()),
        )

    private fun uuid(
        node: JsonNode,
        field: String,
    ): UUID = UUID.fromString(node.required(field).asText())
}

/** The durable consumer of `case.draft_expiring` on the FILING stream while the application is up. */
class DraftExpiryMailConsumer(
    private val runner: ConsumerRunner,
) : SmartLifecycle {
    override fun start() {
        runner.start()
    }

    override fun stop() {
        runner.close()
    }

    override fun isRunning(): Boolean = runner.running
}
