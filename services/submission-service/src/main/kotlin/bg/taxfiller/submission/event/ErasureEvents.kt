package bg.taxfiller.submission.event

import bg.taxfiller.messaging.ConsumerRunner
import bg.taxfiller.messaging.ErasureCompleted
import bg.taxfiller.messaging.ErasureEvents
import bg.taxfiller.messaging.Event
import bg.taxfiller.messaging.OutboxRelay
import bg.taxfiller.messaging.OutboxStore
import bg.taxfiller.submission.service.UserErasureService
import com.fasterxml.jackson.databind.ObjectMapper
import org.slf4j.LoggerFactory
import org.springframework.context.SmartLifecycle
import org.springframework.scheduling.annotation.Scheduled
import java.time.Instant
import java.util.UUID

/** Records `user.erasure_completed` in the outbox, in the caller's transaction. */
interface ErasureEventRecorder {
    fun erasureCompleted(
        userId: UUID,
        at: Instant,
    )
}

class OutboxErasureEventRecorder(
    private val outbox: OutboxStore,
    private val json: ObjectMapper,
) : ErasureEventRecorder {
    override fun erasureCompleted(
        userId: UUID,
        at: Instant,
    ) {
        val id = UUID.randomUUID()
        outbox.add(id, ErasureEvents.ERASURE_COMPLETED, json.writeValueAsString(ErasureCompleted(id, at, userId, SERVICE)), at)
    }

    companion object {
        const val SERVICE = "submission-service"
    }
}

/** Reads `user.deleted` and erases that user's preparations. A malformed message is dropped; a database error retries. */
class UserDeletedListener(
    private val json: ObjectMapper,
    private val service: UserErasureService,
) {
    private val log = LoggerFactory.getLogger(UserDeletedListener::class.java)

    fun onEvent(event: Event) {
        val userId = runCatching { UUID.fromString(json.readTree(event.data)["userId"].asText()) }.getOrNull()
        if (userId == null) {
            log.warn("dropped a malformed user.deleted event deliveries={}", event.deliveries)
            return
        }
        service.erase(userId)
    }
}

/**
 * The durable consumer of `user.deleted` on the IDENTITY stream while the application is up. No idempotency
 * store: the erasure is idempotent and the message is acknowledged only after its transaction committed.
 */
class UserDeletedConsumer(
    private val enabled: Boolean,
    private val runner: ConsumerRunner,
) : SmartLifecycle {
    override fun start() {
        if (enabled) runner.start()
    }

    override fun stop() = runner.close()

    override fun isRunning(): Boolean = runner.running
}

/** Calls the outbox relay on a timer. */
class OutboxScheduler(
    private val relay: OutboxRelay,
) {
    @Scheduled(fixedDelayString = "\${taxfiller.submission.outbox.interval-ms:2000}")
    fun tick() {
        relay.runOnce()
    }
}
