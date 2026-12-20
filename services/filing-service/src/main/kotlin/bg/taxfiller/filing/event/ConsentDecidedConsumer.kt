package bg.taxfiller.filing.event

import bg.taxfiller.filing.model.HealthConsent
import bg.taxfiller.filing.service.HealthConsentService
import bg.taxfiller.messaging.ConsumerRunner
import bg.taxfiller.messaging.Event
import com.fasterxml.jackson.databind.JsonNode
import com.fasterxml.jackson.databind.ObjectMapper
import org.slf4j.LoggerFactory
import org.springframework.context.SmartLifecycle
import java.time.Instant
import java.util.UUID

/**
 * Reads `user.consent_decided` (V13) and hands a `health_data` decision to [HealthConsentService]; other purposes are
 * acknowledged and ignored. A malformed message is dropped; a database error retries.
 */
class ConsentDecidedListener(
    private val json: ObjectMapper,
    private val service: HealthConsentService,
) {
    private val log = LoggerFactory.getLogger(ConsentDecidedListener::class.java)

    fun onEvent(event: Event) {
        val node = runCatching { json.readTree(event.data) }.getOrNull()
        if (node?.get("purpose")?.asText() != HealthConsent.PURPOSE) {
            if (node == null) log.warn("dropped a malformed user.consent_decided event deliveries={}", event.deliveries)
            return
        }
        val consent = consentOf(node)
        if (consent == null) {
            log.warn("dropped a malformed user.consent_decided event deliveries={}", event.deliveries)
            return
        }
        service.apply(consent)
    }

    private fun consentOf(node: JsonNode): HealthConsent? =
        runCatching {
            val decision = node["decision"].asText()
            require(decision == HealthConsent.GIVEN || decision == HealthConsent.WITHDRAWN)
            HealthConsent(
                taxpayerId = UUID.fromString(node["userId"].asText()),
                decision = decision,
                version = node["version"].asText(),
                decidedAt = Instant.parse(node["occurredAt"].asText()),
            )
        }.getOrNull()
}

/**
 * The durable consumer of `user.consent_decided` on the IDENTITY stream. No idempotency store: keeping the newest
 * decision and deleting health answers are both idempotent, and the message is acknowledged only after its transaction
 * committed. Off when `taxfiller.filing.consumer-enabled` is false (tests).
 */
class ConsentDecidedConsumer(
    private val enabled: Boolean,
    private val runner: ConsumerRunner,
) : SmartLifecycle {
    override fun start() {
        if (enabled) runner.start()
    }

    override fun stop() = runner.close()

    override fun isRunning(): Boolean = runner.running
}
