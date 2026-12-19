package bg.taxfiller.notification

import bg.taxfiller.messaging.CommandPublisher
import bg.taxfiller.messaging.EmailDelivery
import bg.taxfiller.notification.client.NatsDeliveryEventPublisher
import com.fasterxml.jackson.databind.ObjectMapper
import com.fasterxml.jackson.module.kotlin.jacksonObjectMapper
import com.fasterxml.jackson.module.kotlin.readValue
import io.kotest.matchers.collections.shouldHaveSize
import io.kotest.matchers.shouldBe
import io.kotest.matchers.string.shouldNotContain
import org.junit.jupiter.api.Test
import java.time.Clock
import java.time.Instant
import java.util.concurrent.CopyOnWriteArrayList

class DeliveryEventPublisherTest {
    private class Recording : CommandPublisher {
        val published = CopyOnWriteArrayList<Triple<String, String, ByteArray>>()

        override fun publish(
            subject: String,
            messageId: String,
            data: ByteArray,
        ) {
            published.add(Triple(subject, messageId, data))
        }
    }

    private val json: ObjectMapper = jacksonObjectMapper().findAndRegisterModules()

    @Test
    fun `sent and failed go to their subjects with a template and an event id, nothing else`() {
        val rec = Recording()
        val events = NatsDeliveryEventPublisher(rec, json, FIXED_CLOCK)
        events.sent("verify_email")
        events.failed("welcome")

        rec.published.map { it.first } shouldBe listOf("notify.email.sent", "notify.email.failed")
        val first = json.readValue<EmailDelivery>(rec.published[0].third)
        first.template shouldBe "verify_email"
        first.eventId.toString() shouldBe rec.published[0].second
        json
            .readTree(rec.published[1].third)
            .fieldNames()
            .asSequence()
            .toSet() shouldBe setOf("eventId", "occurredAt", "template")
    }

    @Test
    fun `a template field that is not a plain name is never published, so no address can leak through it`() {
        val rec = Recording()
        val events = NatsDeliveryEventPublisher(rec, json, FIXED_CLOCK)
        events.failed("someone@example.test")
        events.sent("verify email")
        rec.published shouldHaveSize 0

        events.sent("password_changed")
        String(rec.published.single().third) shouldNotContain "@"
    }

    @Test
    fun `a publish failure is swallowed`() {
        val failing =
            object : CommandPublisher {
                override fun publish(
                    subject: String,
                    messageId: String,
                    data: ByteArray,
                ) = error("nats is away")
            }
        NatsDeliveryEventPublisher(failing, json, FIXED_CLOCK).sent("welcome")
    }
}

private val FIXED_CLOCK: Clock = Clock.fixed(Instant.parse("2026-12-09T10:00:00Z"), java.time.ZoneOffset.UTC)
