package bg.taxfiller.identity.event

import bg.taxfiller.identity.service.ErasureStatusService
import bg.taxfiller.messaging.ConsumerRunner
import bg.taxfiller.messaging.Event
import com.fasterxml.jackson.databind.ObjectMapper
import org.slf4j.LoggerFactory
import org.springframework.context.SmartLifecycle
import java.time.Instant
import java.util.UUID

/** Reads `user.erasure_completed` and hands it to the service. A malformed message is dropped; a database error retries. */
class ErasureConfirmationListener(
    private val json: ObjectMapper,
    private val service: ErasureStatusService,
) {
    private val log = LoggerFactory.getLogger(ErasureConfirmationListener::class.java)

    fun onEvent(event: Event) {
        val body = runCatching { json.readTree(event.data) }.getOrNull()
        val userId = body?.get("userId")?.asText()?.let { runCatching { UUID.fromString(it) }.getOrNull() }
        val name = body?.get("service")?.takeIf { it.isTextual }?.asText()
        val at = body?.get("occurredAt")?.asText()?.let { runCatching { Instant.parse(it) }.getOrNull() }
        if (userId == null || name == null || at == null) {
            log.warn("dropped a malformed erasure confirmation deliveries={}", event.deliveries)
            return
        }
        service.confirmed(userId, name, at)
    }
}

/** Runs the durable consumer of `user.erasure_completed` on the IDENTITY stream while the application is up. */
class ErasureConfirmationConsumer(
    private val runner: ConsumerRunner,
) : SmartLifecycle {
    override fun start() {
        runner.start()
    }

    override fun stop() = runner.close()

    override fun isRunning(): Boolean = runner.running
}
