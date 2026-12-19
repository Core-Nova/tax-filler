package bg.taxfiller.admin.event

import bg.taxfiller.admin.service.SupportErasureService
import bg.taxfiller.messaging.ConsumerRunner
import bg.taxfiller.messaging.Event
import com.fasterxml.jackson.databind.ObjectMapper
import org.slf4j.LoggerFactory
import org.springframework.context.SmartLifecycle
import java.util.UUID

/** Reads `user.deleted` and erases that user's support correspondence. A malformed message is dropped; a database error retries. */
class UserDeletedListener(
    private val json: ObjectMapper,
    private val erasure: SupportErasureService,
) {
    private val log = LoggerFactory.getLogger(UserDeletedListener::class.java)

    fun onEvent(event: Event) {
        val userId = runCatching { UUID.fromString(json.readTree(event.data)["userId"].asText()) }.getOrNull()
        if (userId == null) {
            log.warn("dropped a malformed user.deleted event deliveries={}", event.deliveries)
            return
        }
        erasure.erase(userId)
    }
}

/**
 * The durable consumer `admin-service-user-deleted` of `user.deleted` on the IDENTITY stream while the application is
 * up. No idempotency store: the erasure is idempotent and the message is acknowledged only after its transaction committed.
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

    companion object {
        /** The durable name, as contracts/asyncapi/events.yaml names it for admin-service. */
        const val DURABLE = "admin-service-user-deleted"
    }
}
