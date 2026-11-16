package bg.taxfiller.notification.client

import bg.taxfiller.messaging.CommandPublisher
import bg.taxfiller.messaging.EmailDelivery
import bg.taxfiller.messaging.NotifyEvents
import com.fasterxml.jackson.databind.ObjectMapper
import org.slf4j.LoggerFactory
import java.time.Clock
import java.util.UUID

/**
 * Tells the usage counters how delivery went (`contracts/events/usage.md`). The template name is
 * all an event carries: never the recipient, the address, the link or the message id.
 */
interface DeliveryEventPublisher {
    /** The mail provider accepted the message. */
    fun sent(template: String)

    /** The last delivery attempt failed. */
    fun failed(template: String)
}

/** For `taxfiller.notification.nats.enabled=false` and for tests that do not look at events. */
class NoDeliveryEvents : DeliveryEventPublisher {
    override fun sent(template: String) = Unit

    override fun failed(template: String) = Unit
}

/** Publishes `notify.email.sent` and `notify.email.failed` on the NOTIFY stream. A failed publish is logged and ignored. */
class NatsDeliveryEventPublisher(
    private val publisher: CommandPublisher,
    private val json: ObjectMapper,
    private val clock: Clock,
) : DeliveryEventPublisher {
    private val log = LoggerFactory.getLogger(NatsDeliveryEventPublisher::class.java)

    override fun sent(template: String) = publish(NotifyEvents.SENT, template)

    override fun failed(template: String) = publish(NotifyEvents.FAILED, template)

    private fun publish(
        subject: String,
        template: String,
    ) {
        // a template name is a short identifier; anything else in that field is not published
        if (!TEMPLATE_NAME.matches(template)) return
        try {
            val event = EmailDelivery(UUID.randomUUID(), clock.instant(), template)
            publisher.publish(subject, event.eventId.toString(), json.writeValueAsBytes(event))
        } catch (e: Exception) {
            log.warn("delivery event not published subject={} error={}", subject, e.javaClass.simpleName)
        }
    }

    private companion object {
        val TEMPLATE_NAME = Regex("^[a-z0-9_]{1,64}$")
    }
}
