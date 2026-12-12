package bg.taxfiller.notification.service

import bg.taxfiller.messaging.TransactionRunner
import bg.taxfiller.notification.mapper.EmailEventMapper
import bg.taxfiller.notification.model.AddressHasher
import bg.taxfiller.notification.model.EmailEvent
import bg.taxfiller.notification.model.EmailEventCall
import bg.taxfiller.notification.model.EmailEventSignature
import bg.taxfiller.notification.model.EmailEventTooLargeException
import bg.taxfiller.notification.model.FeatureFlags
import bg.taxfiller.notification.model.InvalidEmailEventSignatureException
import bg.taxfiller.notification.model.SuppressionGate
import bg.taxfiller.notification.model.SuppressionReason
import bg.taxfiller.notification.model.SuppressionUnavailableException
import bg.taxfiller.notification.repository.MessageLogRepository
import bg.taxfiller.notification.repository.SuppressionRepository
import org.slf4j.LoggerFactory
import java.time.Clock
import java.time.Duration
import java.time.OffsetDateTime
import java.time.format.DateTimeParseException

/**
 * The suppression list as the senders see it (U12): an address is looked up by its keyed hash. With the flag
 * `notifications.email_suppression` off, or no hash key configured, nothing is ever suppressed.
 */
class SuppressionService(
    private val repository: SuppressionRepository,
    private val hasher: AddressHasher,
    private val flags: FeatureFlags,
) : SuppressionGate {
    override fun reasonFor(address: String): SuppressionReason? {
        if (!hasher.available || !flags.enabled(FeatureFlags.EMAIL_SUPPRESSION, null)) return null
        return repository.reasonOf(hasher.hash(address))
    }
}

/** What the webhook needs besides storage: the signature check, the reader of the body and the address hash. */
class EmailEventPorts(
    val signature: EmailEventSignature,
    val mapper: EmailEventMapper,
    val hasher: AddressHasher,
)

/** How much the webhook takes: the largest body and how far the provider's time may be from ours. */
data class EmailEventSettings(
    val maxBytes: Int,
    val maxSkew: Duration,
)

/**
 * The provider-neutral webhook for delivery events (U12). In this order, before anything of the body is read: its size
 * (413), the signature over the time and the exact bytes (401 `invalid_signature`, also for a time more than
 * [EmailEventSettings.maxSkew] off and for every call while no secret is configured), the hash key (503). Then the
 * body (400 when malformed). A repeat of an event id does nothing. A hard bounce or a complaint puts the address on the
 * list (as a keyed hash; a soft bounce changes nothing), tied to the account of the provider message id when the log
 * knows it. The address and the body are never stored or logged.
 */
class EmailEventService(
    private val ports: EmailEventPorts,
    private val suppressions: SuppressionRepository,
    private val messageLog: MessageLogRepository,
    private val tx: TransactionRunner,
    private val clock: Clock,
    private val settings: EmailEventSettings,
) {
    private val log = LoggerFactory.getLogger(EmailEventService::class.java)

    fun receive(call: EmailEventCall) {
        if (call.body.size > settings.maxBytes) throw EmailEventTooLargeException()
        verify(call)
        if (!ports.hasher.available) throw SuppressionUnavailableException()
        val event = ports.mapper.parse(call.body) ?: return
        tx.inTransaction { record(event) }
    }

    private fun verify(call: EmailEventCall) {
        val timestamp = call.timestamp?.trim().orEmpty()
        val sent =
            try {
                OffsetDateTime.parse(timestamp).toInstant()
            } catch (_: DateTimeParseException) {
                throw InvalidEmailEventSignatureException()
            }
        if (!ports.signature.valid(timestamp, call.body, call.signature)) throw InvalidEmailEventSignatureException()
        if (Duration.between(sent, clock.instant()).abs() > settings.maxSkew) throw InvalidEmailEventSignatureException()
    }

    private fun record(event: EmailEvent) {
        val now = clock.instant()
        if (!suppressions.markEventSeen(event.eventId, event.type, now)) {
            log.info("email event repeated type={}", event.type.code)
            return
        }
        val reason = event.type.suppression ?: return
        val userId = event.providerMessageId?.let(messageLog::recipientOfProvider)
        suppressions.suppress(ports.hasher.hash(event.address), reason, userId, now)
        log.info("address suppressed reason={}", reason.code)
    }
}
