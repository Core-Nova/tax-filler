package bg.taxfiller.identity

import bg.taxfiller.messaging.CommandPublisher
import bg.taxfiller.messaging.UserEvent
import com.fasterxml.jackson.databind.ObjectMapper
import com.fasterxml.jackson.module.kotlin.readValue
import io.kotest.matchers.collections.shouldContain
import io.kotest.matchers.collections.shouldHaveSize
import io.kotest.matchers.shouldBe
import io.kotest.matchers.string.shouldNotContain
import org.junit.jupiter.api.Test
import org.springframework.beans.factory.annotation.Autowired
import org.springframework.http.MediaType
import org.springframework.test.web.servlet.post
import org.springframework.transaction.PlatformTransactionManager
import org.springframework.transaction.support.TransactionTemplate
import java.time.Clock
import java.util.UUID
import java.util.concurrent.CopyOnWriteArrayList

/** user.registered and user.verified (contracts/events/usage.md). */
class UsageEventsTest : IdentityTestBase() {
    @Autowired lateinit var usage: CapturingUsageEvents

    @Autowired lateinit var txManager: PlatformTransactionManager

    private fun verify(token: String) =
        mvc.post("/users/verify") {
            contentType = MediaType.APPLICATION_JSON
            content = json.writeValueAsString(mapOf("token" to token))
        }

    @Test
    fun `registration publishes user registered once, a repeated registration does not`() {
        val email = newEmail()
        repeat(2) {
            mvc.post("/users") {
                contentType = MediaType.APPLICATION_JSON
                content = json.writeValueAsString(mapOf("email" to email, "password" to PASSWORD))
            }
        }
        usage.registered.filter { it == userId(email) } shouldHaveSize 1
    }

    @Test
    fun `the first use of a verification link publishes user verified, a second link does not`() {
        val email = newEmail()
        mvc.post("/users") {
            contentType = MediaType.APPLICATION_JSON
            content = json.writeValueAsString(mapOf("email" to email, "password" to PASSWORD))
        }
        val first = notifier.tokenFor(email)
        clock.advance(java.time.Duration.ofSeconds(61))
        mvc.post("/users") {
            contentType = MediaType.APPLICATION_JSON
            content = json.writeValueAsString(mapOf("email" to email, "password" to PASSWORD))
        }
        val second = notifier.tokenFor(email)

        verify(first)
        verify(first) // used link: refused, no event
        verify(second) // second link after verification: no second event
        usage.verified.filter { it == userId(email) } shouldHaveSize 1
    }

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

    @Test
    fun `events have the contract subject, payload and message id and go out after commit only`() {
        val rec = Recording()
        val real = NatsUsageEventPublisher(rec, json, Clock.systemUTC())
        val userId = UUID.randomUUID()
        val tx = TransactionTemplate(txManager)

        tx.executeWithoutResult {
            real.userRegistered(userId)
            rec.published shouldHaveSize 0
        }
        real.userVerified(userId)
        rec.published.map { it.first } shouldBe listOf("user.registered", "user.verified")
        val (_, id, data) = rec.published.first()
        val event = json.readValue<UserEvent>(data)
        event.userId shouldBe userId
        event.eventId.toString() shouldBe id
        String(data) shouldNotContain "@"
        json
            .readTree(data)
            .fieldNames()
            .asSequence()
            .toList() shouldContain "occurredAt"

        tx.executeWithoutResult {
            real.userRegistered(UUID.randomUUID())
            it.setRollbackOnly()
        }
        rec.published shouldHaveSize 2
    }

    @Test
    fun `a publish failure does not break the caller`() {
        val failing =
            object : CommandPublisher {
                override fun publish(
                    subject: String,
                    messageId: String,
                    data: ByteArray,
                ) = error("nats is away")
            }
        NatsUsageEventPublisher(failing, ObjectMapper().findAndRegisterModules(), Clock.systemUTC()).userRegistered(UUID.randomUUID())
    }
}
