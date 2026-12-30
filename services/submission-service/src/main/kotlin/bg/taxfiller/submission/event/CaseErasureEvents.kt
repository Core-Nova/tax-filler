package bg.taxfiller.submission.event

import bg.taxfiller.messaging.CaseEvents
import bg.taxfiller.messaging.ConsumerRunner
import bg.taxfiller.messaging.Event
import bg.taxfiller.submission.model.CaseErasure
import bg.taxfiller.submission.service.CaseErasureService
import com.fasterxml.jackson.databind.JsonNode
import com.fasterxml.jackson.databind.ObjectMapper
import org.slf4j.LoggerFactory
import org.springframework.context.SmartLifecycle
import java.util.UUID

/** filing-service's events that end prepared copies (contracts/asyncapi/events.yaml, stream FILING). */
object CaseErasureEvents {
    const val CASE_DELETED = CaseEvents.DELETED
    const val HEALTH_DATA_ERASED = "case.health_data_erased"
}

/**
 * Reads `case.deleted` and `case.health_data_erased` and deletes the prepared copies they name. A malformed message is
 * dropped; a database error retries. A return that held no health data (no `preparedBefore`) keeps its copies.
 */
class CaseErasureListener(
    private val json: ObjectMapper,
    private val service: CaseErasureService,
) {
    private val log = LoggerFactory.getLogger(CaseErasureListener::class.java)

    fun onEvent(event: Event) {
        val node = runCatching { json.readTree(event.data) }.getOrNull()
        val caseId = node?.let { idOf(it, "caseId") }
        if (node == null || caseId == null) {
            log.warn("dropped a malformed {} event deliveries={}", event.subject, event.deliveries)
            return
        }
        when (event.subject) {
            CaseErasureEvents.CASE_DELETED -> service.erase(CaseErasure(caseId, taxpayerId = idOf(node, "taxpayerId")))
            CaseErasureEvents.HEALTH_DATA_ERASED -> healthDataErased(caseId, node)
        }
    }

    private fun healthDataErased(
        caseId: UUID,
        node: JsonNode,
    ) {
        val before = node.path("preparedBefore")
        if (before.isIntegralNumber) service.erase(CaseErasure(caseId, before.asInt(), idOf(node, "taxpayerId")))
    }

    private fun idOf(
        node: JsonNode,
        field: String,
    ): UUID? = runCatching { UUID.fromString(node.path(field).asText()) }.getOrNull()
}

/**
 * One durable consumer on the FILING stream while the application is up. No idempotency store: the deletion is idempotent
 * and the message is acknowledged only after its transaction committed.
 */
class CaseErasureConsumer(
    private val enabled: Boolean,
    private val runner: ConsumerRunner,
) : SmartLifecycle {
    override fun start() {
        if (enabled) runner.start()
    }

    override fun stop() = runner.close()

    override fun isRunning(): Boolean = runner.running
}
