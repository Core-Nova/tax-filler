package bg.taxfiller.notification.event

import bg.taxfiller.messaging.ConsumerRunner
import bg.taxfiller.messaging.Event
import bg.taxfiller.notification.model.CaseMailEvent
import bg.taxfiller.notification.model.CaseMailKind
import bg.taxfiller.notification.service.CaseMailService
import com.fasterxml.jackson.databind.JsonNode
import com.fasterxml.jackson.databind.ObjectMapper
import org.slf4j.LoggerFactory
import org.springframework.context.SmartLifecycle
import java.util.UUID

/**
 * Reads `case.documents_requested` and `case.awaiting_approval` of filing-service (tolerant: unknown fields and a newer
 * `schemaVersion` are ignored) and hands them to [CaseMailService]. A malformed event is dropped (acknowledged); a
 * failure to ask identity-service or to send throws, so the queue redelivers.
 */
class CaseMailListener(
    private val json: ObjectMapper,
    private val service: CaseMailService,
) {
    private val log = LoggerFactory.getLogger(CaseMailListener::class.java)

    fun onEvent(
        kind: CaseMailKind,
        event: Event,
    ) {
        val mail = runCatching { parse(json.readTree(event.data), kind) }.getOrNull()
        if (mail == null) {
            log.warn("dropped a malformed case event kind={} deliveries={}", kind.template, event.deliveries)
            return
        }
        service.handle(mail)
    }

    private fun parse(
        node: JsonNode,
        kind: CaseMailKind,
    ): CaseMailEvent =
        CaseMailEvent(
            kind = kind,
            subjectId = uuid(node, kind.messageField),
            caseId = uuid(node, "caseId"),
            taxpayerId = uuid(node, "taxpayerId"),
            actorId = uuid(node, "actorId"),
        )

    private fun uuid(
        node: JsonNode,
        field: String,
    ): UUID = UUID.fromString(node.required(field).asText())
}

/** The durable consumers of the case events on the FILING stream while the application is up. */
class CaseMailConsumers(
    private val runners: List<ConsumerRunner>,
) : SmartLifecycle {
    override fun start() {
        runners.forEach { it.start() }
    }

    override fun stop() = runners.forEach { it.close() }

    override fun isRunning(): Boolean = runners.any { it.running }
}
