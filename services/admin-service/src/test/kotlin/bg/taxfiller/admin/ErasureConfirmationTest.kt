package bg.taxfiller.admin

import bg.taxfiller.admin.contract.EventSchemaAssert
import bg.taxfiller.admin.event.UserDeletedListener
import bg.taxfiller.messaging.ErasureEvents
import bg.taxfiller.messaging.Event
import com.fasterxml.jackson.databind.ObjectMapper
import io.kotest.matchers.collections.shouldHaveSize
import io.kotest.matchers.shouldBe
import org.junit.jupiter.api.Test
import org.springframework.beans.factory.annotation.Autowired
import org.springframework.boot.test.context.SpringBootTest
import org.springframework.context.annotation.Import
import org.springframework.jdbc.core.JdbcTemplate
import org.springframework.test.context.DynamicPropertyRegistry
import org.springframework.test.context.DynamicPropertySource
import java.util.UUID

/** M14 / OP08: after `user.deleted` admin-service confirms with `user.erasure_completed`, once per person, ids only. */
@SpringBootTest(properties = ["taxfiller.admin.nats.enabled=false"])
@Import(TestBeans::class)
class ErasureConfirmationTest {
    companion object {
        @JvmStatic
        @DynamicPropertySource
        fun database(registry: DynamicPropertyRegistry) = databaseProperties(registry)
    }

    @Autowired lateinit var listener: UserDeletedListener

    @Autowired lateinit var jdbc: JdbcTemplate

    @Autowired lateinit var json: ObjectMapper

    private fun deliver(
        userId: UUID,
        deliveries: Long = 1,
    ) {
        val body = """{"eventId":"${UUID.randomUUID()}","occurredAt":"2026-12-19T10:00:00Z","userId":"$userId"}"""
        listener.onEvent(Event(ErasureEvents.USER_DELETED, body.toByteArray(), null, deliveries))
    }

    private fun confirmations(userId: UUID): List<String> =
        jdbc.queryForList(
            "select payload::text from outbox_event where subject = ? and payload->>'userId' = ?",
            String::class.java,
            ErasureEvents.ERASURE_COMPLETED,
            userId.toString(),
        )

    private fun confirmationCount(): Int =
        jdbc.queryForObject(
            "select count(*) from outbox_event where subject = ?",
            Int::class.java,
            ErasureEvents.ERASURE_COMPLETED,
        )!!

    @Test
    fun `one confirmation per person, also when the command arrives twice, and it carries ids and the service name only`() {
        val gone = UUID.fromString("00000000-0000-4000-8000-00000000e001")
        val other = UUID.fromString("00000000-0000-4000-8000-00000000e002")
        deliver(gone)
        deliver(gone, deliveries = 2)

        val payloads = confirmations(gone)
        payloads shouldHaveSize 1
        confirmations(other) shouldHaveSize 0
        val event = json.readTree(payloads.single())
        event["service"].asText() shouldBe "admin-service"
        event.fieldNames().asSequence().toSet() shouldBe setOf("eventId", "occurredAt", "userId", "service")
        EventSchemaAssert.assertValid(ErasureEvents.ERASURE_COMPLETED, payloads.single())
    }

    @Test
    fun `a person with no support requests is confirmed too, and a malformed command confirms nothing`() {
        val quiet = UUID.fromString("00000000-0000-4000-8000-00000000e003")
        val before = confirmationCount()
        listener.onEvent(Event(ErasureEvents.USER_DELETED, "garbage".toByteArray(), null, 1))
        confirmationCount() shouldBe before
        deliver(quiet)
        confirmations(quiet) shouldHaveSize 1
    }
}
