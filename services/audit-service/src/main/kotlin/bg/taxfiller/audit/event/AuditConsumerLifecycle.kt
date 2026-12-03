package bg.taxfiller.audit.event

import bg.taxfiller.audit.service.DecisionIngestService
import bg.taxfiller.audit.service.ErasureService
import bg.taxfiller.messaging.AuditEvents
import bg.taxfiller.messaging.ConsumerRunner
import bg.taxfiller.messaging.ConsumerSettings
import bg.taxfiller.messaging.ErasureEvents
import bg.taxfiller.messaging.Event
import bg.taxfiller.messaging.IdentityEvents
import bg.taxfiller.messaging.UserDeleted
import com.fasterxml.jackson.core.JacksonException
import com.fasterxml.jackson.databind.ObjectMapper
import org.slf4j.LoggerFactory
import org.springframework.context.SmartLifecycle
import java.time.Duration

/**
 * The two durable consumers, started with the application (connecting is retried until NATS answers):
 * - `audit-service-decisions` on `audit.decision.v1` (stream AUDIT). One thread per replica handles messages one at a
 *   time; a message is acknowledged after its row is committed. A storing failure is retried for days (the stream
 *   keeps 30), so a database outage loses nothing.
 * - `audit-service-user-deleted` on `user.deleted` (stream IDENTITY): notes the subject as erased.
 */
class AuditConsumerLifecycle(
    private val natsUrl: String,
    private val ingest: DecisionIngestService,
    private val erasure: ErasureService,
    private val json: ObjectMapper,
) : SmartLifecycle {
    private val log = LoggerFactory.getLogger(AuditConsumerLifecycle::class.java)
    private val runners = mutableListOf<ConsumerRunner>()

    @Volatile private var running = false

    override fun isRunning(): Boolean = running

    @Synchronized
    override fun start() {
        if (running) return
        running = true
        runners += ConsumerRunner(natsUrl, "audit-service-decisions", AuditEvents.streamSpec, DECISIONS) { ingest.ingest(it.data) }.start()
        runners += ConsumerRunner(natsUrl, "audit-service-erasure", IdentityEvents.streamSpec, USER_DELETED, ::onUserDeleted).start()
    }

    internal fun onUserDeleted(event: Event) {
        val payload =
            try {
                json.readValue(event.data, UserDeleted::class.java)
            } catch (_: JacksonException) {
                log.warn("user.deleted ignored: malformed")
                return
            }
        erasure.subjectDeleted(payload.userId.toString(), payload.occurredAt)
    }

    @Synchronized
    override fun stop() {
        running = false
        runners.forEach { it.close() }
        runners.clear()
    }

    private companion object {
        /** About two weeks of retries at the last backoff step: a record is never given up on quickly. */
        const val DECISION_MAX_DELIVERIES = 10_000

        val DECISIONS =
            ConsumerSettings(
                AuditEvents.STREAM,
                "audit-service-decisions",
                AuditEvents.DECISION,
                maxDeliveries = DECISION_MAX_DELIVERIES,
                backoff = listOf(Duration.ofSeconds(1), Duration.ofSeconds(10), Duration.ofMinutes(1), Duration.ofMinutes(2)),
            )

        val USER_DELETED = ConsumerSettings(ErasureEvents.STREAM, "audit-service-user-deleted", ErasureEvents.USER_DELETED)
    }
}
