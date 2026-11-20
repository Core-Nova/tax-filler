package bg.taxfiller.filing.event

import bg.taxfiller.filing.service.UserErasureService
import bg.taxfiller.messaging.ConsumerRunner
import bg.taxfiller.messaging.Event
import com.fasterxml.jackson.databind.ObjectMapper
import org.slf4j.LoggerFactory
import org.springframework.context.SmartLifecycle
import java.util.UUID

/** Reads `user.deleted` and erases that user's data. A malformed message is dropped; a database error retries. */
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
 * The durable consumer of `user.deleted` on the IDENTITY stream. No idempotency store: the erasure itself is
 * idempotent, and the message is acknowledged only after its transaction committed. Off when
 * `taxfiller.filing.consumer-enabled` is false (tests).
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
