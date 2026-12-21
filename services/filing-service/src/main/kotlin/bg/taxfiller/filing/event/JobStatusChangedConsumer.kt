package bg.taxfiller.filing.event

import bg.taxfiller.filing.service.FiledNoticeService
import bg.taxfiller.filing.service.JobStatusChange
import bg.taxfiller.messaging.ConsumerRunner
import bg.taxfiller.messaging.Event
import com.fasterxml.jackson.databind.JsonNode
import com.fasterxml.jackson.databind.ObjectMapper
import org.slf4j.LoggerFactory
import org.springframework.context.SmartLifecycle
import java.util.UUID

/**
 * Reads work-service's `work.job.status_changed.v1` (AF60) and hands a move to `filed` to [FiledNoticeService]. A tolerant
 * reader: `caseId` is optional (work-service adds it with AF60) and unknown fields are ignored; any other status is
 * acknowledged and ignored. A malformed message is dropped (logged without its payload); a database error retries.
 */
class JobStatusChangedListener(
    private val json: ObjectMapper,
    private val service: FiledNoticeService,
) {
    private val log = LoggerFactory.getLogger(JobStatusChangedListener::class.java)

    fun onEvent(event: Event) {
        val node = runCatching { json.readTree(event.data) }.getOrNull()
        val change = node?.let { changeOf(it) }
        if (change == null) {
            log.warn("dropped a malformed work.job.status_changed.v1 event deliveries={}", event.deliveries)
            return
        }
        service.onJobStatusChanged(change)
    }

    private fun changeOf(node: JsonNode): JobStatusChange? =
        runCatching {
            JobStatusChange(
                eventId = UUID.fromString(node["eventId"].asText()),
                firmId = UUID.fromString(node["firmId"].asText()),
                to = node["to"].asText(),
                caseId = node["caseId"]?.takeIf { !it.isNull }?.let { UUID.fromString(it.asText()) },
            )
        }.getOrNull()
}

/**
 * The durable consumer of `work.job.status_changed.v1` on the WORK stream (durable `<prefix>-work-job-status-changed`).
 * Off when `taxfiller.filing.consumer-enabled` is false (tests).
 */
class JobStatusChangedConsumer(
    private val enabled: Boolean,
    private val runner: ConsumerRunner,
) : SmartLifecycle {
    override fun start() {
        if (enabled) runner.start()
    }

    override fun stop() = runner.close()

    override fun isRunning(): Boolean = runner.running
}
