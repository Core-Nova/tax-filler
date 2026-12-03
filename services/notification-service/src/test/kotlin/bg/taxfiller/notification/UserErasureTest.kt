package bg.taxfiller.notification

import bg.taxfiller.messaging.Event
import bg.taxfiller.messaging.FutureEvents
import bg.taxfiller.notification.event.UserDeletedListener
import bg.taxfiller.notification.model.EmailRequest
import bg.taxfiller.notification.service.EmailDispatchService
import com.fasterxml.jackson.databind.ObjectMapper
import io.kotest.matchers.collections.shouldHaveSize
import io.kotest.matchers.shouldBe
import org.junit.jupiter.api.Test
import org.springframework.beans.factory.annotation.Autowired
import org.springframework.boot.test.context.SpringBootTest
import org.springframework.context.annotation.Import
import org.springframework.jdbc.core.simple.JdbcClient
import org.springframework.test.context.DynamicPropertyRegistry
import org.springframework.test.context.DynamicPropertySource
import java.util.UUID

/** M14: `user.deleted` erases the message log rows of that user and is confirmed once through the outbox. */
@SpringBootTest(properties = ["taxfiller.notification.nats.enabled=false"])
@Import(TestBeans::class)
class UserErasureTest {
    companion object {
        @JvmStatic
        @DynamicPropertySource
        fun database(registry: DynamicPropertyRegistry) {
            registry.add("spring.datasource.url") { TestDatabase.url }
            registry.add("spring.flyway.default-schema") { TestDatabase.schema }
        }
    }

    @Autowired lateinit var listener: UserDeletedListener

    @Autowired lateinit var dispatch: EmailDispatchService

    @Autowired lateinit var jdbc: JdbcClient

    @Autowired lateinit var json: ObjectMapper

    private fun send(userId: UUID) =
        dispatch.handle(
            EmailRequest(
                "msg-" + UUID.randomUUID(),
                "verify_email",
                "bg",
                userId,
                "erasure-${UUID.randomUUID()}@example.test",
                mapOf("link" to "https://app.taxfiller.localhost/verify-email?token=abc"),
                "user.registered",
            ),
        )

    private fun deliver(userId: UUID) =
        listener.onEvent(
            Event("user.deleted", json.writeValueAsBytes(mapOf("userId" to userId.toString())), UUID.randomUUID().toString(), 1),
        )

    private fun deliverNewer(userId: UUID) =
        listener.onEvent(
            FutureEvents.newerEvent(
                "user.deleted",
                """{"eventId":"${UUID.randomUUID()}","occurredAt":"2026-11-17T10:00:00Z","userId":"$userId"}""",
            ),
        )

    private fun logRows(userId: UUID): Int =
        jdbc
            .sql("select count(*) from message_log where recipient_user_id = ?")
            .param(userId)
            .query(Int::class.java)
            .single()

    private fun confirmations(userId: UUID): List<String> =
        jdbc
            .sql("select payload::text from outbox_event where subject = 'user.erasure_completed' and payload->>'userId' = ?")
            .param(userId.toString())
            .query(String::class.java)
            .list()

    @Test
    fun `PV15b a user_deleted of a newer schema version with unknown fields erases like any other`() {
        val gone = UUID.randomUUID()
        send(gone)
        logRows(gone) shouldBe 1
        deliverNewer(gone)
        logRows(gone) shouldBe 0
        confirmations(gone) shouldHaveSize 1
    }

    @Test
    fun `erases the message log of that user and nothing of another`() {
        val gone = UUID.randomUUID()
        val kept = UUID.randomUUID()
        send(gone)
        send(gone)
        send(kept)
        logRows(gone) shouldBe 2

        deliver(gone)

        logRows(gone) shouldBe 0
        logRows(kept) shouldBe 1
    }

    @Test
    fun `a redelivery confirms once, with ids and a timestamp only, and a malformed event is dropped`() {
        val gone = UUID.randomUUID()
        send(gone)
        deliver(gone)
        deliver(gone)
        val payloads = confirmations(gone)
        payloads shouldHaveSize 1
        val event = json.readTree(payloads.single())
        event["service"].asText() shouldBe "notification-service"
        event.fieldNames().asSequence().toSet() shouldBe setOf("eventId", "occurredAt", "userId", "service")
        listener.onEvent(Event("user.deleted", "{}".toByteArray(), null, 1))
    }
}
