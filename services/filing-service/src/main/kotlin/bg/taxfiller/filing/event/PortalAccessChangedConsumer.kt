package bg.taxfiller.filing.event

import bg.taxfiller.filing.model.PortalAccessChange
import bg.taxfiller.filing.service.PortalContactService
import bg.taxfiller.messaging.ConsumerRunner
import bg.taxfiller.messaging.Event
import com.fasterxml.jackson.databind.JsonNode
import com.fasterxml.jackson.databind.ObjectMapper
import org.slf4j.LoggerFactory
import org.springframework.context.SmartLifecycle
import java.time.Instant
import java.util.UUID

/**
 * Reads practice-service's `practice.portal.access_changed.v1` (AF57) into [PortalContactService]. A tolerant reader:
 * only the ids, `active` and `occurredAt` are read. A malformed message is dropped (logged without its payload); a
 * database error retries.
 */
class PortalAccessChangedListener(
    private val json: ObjectMapper,
    private val service: PortalContactService,
) {
    private val log = LoggerFactory.getLogger(PortalAccessChangedListener::class.java)

    fun onEvent(event: Event) {
        val change = runCatching { json.readTree(event.data) }.getOrNull()?.let { changeOf(it) }
        if (change == null) {
            log.warn("dropped a malformed practice.portal.access_changed.v1 event deliveries={}", event.deliveries)
            return
        }
        service.apply(change)
    }

    fun changeOf(node: JsonNode): PortalAccessChange? =
        runCatching {
            PortalAccessChange(
                portalAccessId = UUID.fromString(node["portalAccessId"].asText()),
                firmId = UUID.fromString(node["firmId"].asText()),
                clientId = UUID.fromString(node["clientId"].asText()),
                accountId = node["accountId"]?.takeIf { !it.isNull }?.let { UUID.fromString(it.asText()) },
                active = node["active"].asBoolean(),
                occurredAt = Instant.parse(node["occurredAt"].asText()),
            )
        }.getOrNull()
}

/**
 * The durable consumer of `practice.portal.access_changed.v1` on the PRACTICE stream (durable
 * `<prefix>-practice-portal-access`). Off when `taxfiller.filing.consumer-enabled` is false (tests).
 */
class PortalAccessChangedConsumer(
    private val enabled: Boolean,
    private val runner: ConsumerRunner,
) : SmartLifecycle {
    override fun start() {
        if (enabled) runner.start()
    }

    override fun stop() = runner.close()

    override fun isRunning(): Boolean = runner.running
}
