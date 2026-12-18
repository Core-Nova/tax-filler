package bg.taxfiller.notification.contract

import bg.taxfiller.messaging.CommandPublisher
import bg.taxfiller.messaging.ErasureEvents
import bg.taxfiller.messaging.NotifyEvents
import bg.taxfiller.messaging.OutboxMessage
import bg.taxfiller.messaging.OutboxStore
import bg.taxfiller.notification.client.NatsDeliveryEventPublisher
import bg.taxfiller.notification.event.OutboxErasureEventRecorder
import com.fasterxml.jackson.databind.ObjectMapper
import com.fasterxml.jackson.databind.SerializationFeature
import io.kotest.matchers.shouldBe
import org.junit.jupiter.api.Test
import org.springframework.http.converter.json.Jackson2ObjectMapperBuilder
import java.time.Clock
import java.time.Instant
import java.time.ZoneOffset
import java.util.UUID

/** TP05: the one event notification-service records in its outbox, built by its own recorder, satisfies contracts/asyncapi/events.yaml. */
class EventContractTest {
    /** The mapper as Spring Boot configures it for the service: dates as ISO strings, not numbers. */
    private val json =
        Jackson2ObjectMapperBuilder
            .json()
            .featuresToDisable(SerializationFeature.WRITE_DATES_AS_TIMESTAMPS)
            .build<ObjectMapper>()
    private val sent = mutableListOf<Pair<String, String>>()

    private val outbox =
        object : OutboxStore {
            override fun add(
                id: UUID,
                subject: String,
                payloadJson: String,
                createdAt: Instant,
            ) {
                sent += subject to payloadJson
            }

            override fun claimDue(
                now: Instant,
                limit: Int,
            ): List<OutboxMessage> = error("not used")

            override fun markPublished(
                id: UUID,
                at: Instant,
            ) = error("not used")

            override fun markFailed(
                id: UUID,
                attempts: Int,
                nextAttemptAt: Instant,
            ) = error("not used")

            override fun purgePublishedBefore(cutoff: Instant): Int = error("not used")
        }

    @Test
    fun `the erasure completed event matches the catalogue`() {
        OutboxErasureEventRecorder(outbox, json).erasureCompleted(UUID.randomUUID(), Instant.parse("2027-01-10T08:00:00Z"))
        sent.map { it.first } shouldBe listOf(ErasureEvents.ERASURE_COMPLETED)
        sent.forEach { (subject, payload) -> EventSchemaAssert.assertValid(subject, payload) }
    }

    @Test
    fun `the delivery events match the catalogue`() {
        val published = mutableListOf<Pair<String, String>>()
        val bus =
            object : CommandPublisher {
                override fun publish(
                    subject: String,
                    messageId: String,
                    data: ByteArray,
                ) {
                    published += subject to String(data)
                }
            }
        val publisher = NatsDeliveryEventPublisher(bus, json, Clock.fixed(Instant.parse("2027-01-10T08:00:00Z"), ZoneOffset.UTC))
        publisher.sent("welcome")
        publisher.failed("documents_requested")
        published.map { it.first } shouldBe listOf(NotifyEvents.SENT, NotifyEvents.FAILED)
        published.forEach { (subject, payload) -> EventSchemaAssert.assertValid(subject, payload) }
    }

    @Test
    fun `a payload that breaks the contract is refused`() {
        EventSchemaAssert.problems("user.erasure_completed", """{"eventId":"nope"}""").isNotEmpty() shouldBe true
        EventSchemaAssert.problems("notification.nothing", "{}").single() shouldBe "notification.nothing is not a channel of the catalogue"
    }
}
