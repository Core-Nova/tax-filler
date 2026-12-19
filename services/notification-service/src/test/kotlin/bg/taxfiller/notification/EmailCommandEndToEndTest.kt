package bg.taxfiller.notification

import bg.taxfiller.messaging.Bus
import bg.taxfiller.messaging.EmailRecipient
import bg.taxfiller.messaging.EmailRequested
import bg.taxfiller.messaging.FutureEvents
import bg.taxfiller.messaging.JetStreamCommandPublisher
import bg.taxfiller.messaging.NotifyContract
import bg.taxfiller.messaging.StreamSpec
import bg.taxfiller.notification.repository.MessageLogRepository
import com.fasterxml.jackson.databind.ObjectMapper
import io.kotest.matchers.shouldBe
import io.kotest.matchers.string.shouldContain
import org.junit.jupiter.api.AfterAll
import org.junit.jupiter.api.Test
import org.springframework.beans.factory.annotation.Autowired
import org.springframework.boot.test.context.SpringBootTest
import org.springframework.test.context.DynamicPropertyRegistry
import org.springframework.test.context.DynamicPropertySource
import java.net.URI
import java.net.URLEncoder
import java.net.http.HttpClient
import java.net.http.HttpRequest
import java.net.http.HttpResponse
import java.time.Duration
import java.util.UUID

/**
 * The whole path with the real NATS and Mailpit from `pnpm infra:up`: publish the command,
 * the consumer picks it up, the template is rendered, SMTP delivers, the log row says so.
 * Uses its own stream and subject so it never touches the shared NOTIFY stream.
 */
@SpringBootTest
class EmailCommandEndToEndTest {
    companion object {
        private val tag = "e2e" + System.nanoTime().toString(36)
        private val stream = tag.uppercase()
        private val subject = "$tag.notify.email.requested"
        private val publisher =
            JetStreamCommandPublisher("nats://localhost:4222", "e2e-test", StreamSpec(stream, listOf("$tag.>"), NotifyContract.RETENTION))

        @JvmStatic
        @DynamicPropertySource
        fun properties(registry: DynamicPropertyRegistry) {
            registry.add("spring.datasource.url") { TestDatabase.url }
            registry.add("spring.flyway.default-schema") { TestDatabase.schema }
            registry.add("taxfiller.notification.nats.stream") { stream }
            registry.add("taxfiller.notification.nats.stream-subjects") { "$tag.>" }
            registry.add("taxfiller.notification.nats.subject") { subject }
            registry.add("taxfiller.notification.nats.durable") { "durable-$tag" }
        }

        @JvmStatic
        @AfterAll
        fun cleanup() {
            publisher.close()
            Bus.connect("nats://localhost:4222", "e2e-cleanup").use { nc -> runCatching { nc.jetStreamManagement().deleteStream(stream) } }
        }
    }

    @Autowired lateinit var json: ObjectMapper

    @Autowired lateinit var log: MessageLogRepository

    private fun command(
        id: String,
        email: String,
        template: String = "verify_email",
        params: Map<String, String> = mapOf("link" to "https://app.taxfiller.localhost/verify-email?token=e2e-$id"),
    ) = EmailRequested(id, template, "bg", EmailRecipient(UUID.randomUUID(), email), params, "user.registered")

    private fun publish(command: EmailRequested) = publisher.publish(subject, command.messageId, json.writeValueAsBytes(command))

    private fun get(path: String): String =
        HttpClient
            .newHttpClient()
            .send(HttpRequest.newBuilder(URI("http://localhost:8025$path")).build(), HttpResponse.BodyHandlers.ofString())
            .body()

    private fun mailpitCount(to: String): Int =
        Regex(
            "\"messages_count\":(\\d+)",
        ).find(get("/api/v1/search?query=" + URLEncoder.encode("to:$to", "UTF-8")))!!.groupValues[1].toInt()

    private fun await(
        what: String,
        condition: () -> Boolean,
    ) {
        repeat(60) {
            if (condition()) return
            Thread.sleep(250) // test-quality: allow-sleep polls the real Mailpit/NATS container until the message arrives
        }
        error("timed out waiting for $what")
    }

    @Test
    fun `a published command ends up as one email in Mailpit and a sent row in the log`() {
        val id = "e2e-" + UUID.randomUUID()
        val to = "e2e-$id@example.test"
        val cmd = command(id, to)
        publish(cmd)
        publish(cmd) // same message id: dropped by the stream's duplicate window
        await("the email in Mailpit") { mailpitCount(to) >= 1 }
        await("the sent row") { log.statusOf(id)?.code == "sent" }

        // a second copy that slips past the stream (no Msg-Id) is stopped by the log
        publisher.publish(subject, "different-nats-id-" + UUID.randomUUID(), json.writeValueAsBytes(cmd))
        Thread.sleep(1500) // test-quality: allow-sleep proves a negative: no second mail may appear in the real Mailpit
        mailpitCount(to) shouldBe 1

        val message =
            get(
                "/api/v1/message/" +
                    Regex("\"ID\":\"([^\"]+)\"").find(get("/api/v1/search?query=" + URLEncoder.encode("to:$to", "UTF-8")))!!.groupValues[1],
            )
        message shouldContain "Потвърдете имейла си"
        message shouldContain "token=e2e-$id"
    }

    @Test
    fun `PV15b a command of a newer schema version with an unknown field is sent like any other`() {
        val id = "e2e-future-" + UUID.randomUUID()
        val body = FutureEvents.newer(subject, json.writeValueAsString(command(id, "e2e-$id@example.test")))
        publisher.publish(subject, id, body)
        await("the sent row") { log.statusOf(id)?.code == "sent" }
        mailpitCount("e2e-$id@example.test") shouldBe 1
    }

    @Test
    fun `an unknown template is refused and the consumer keeps working`() {
        val bad = "e2e-bad-" + UUID.randomUUID()
        publish(command(bad, "e2e-$bad@example.test", template = "tax_summary"))
        val good = "e2e-good-" + UUID.randomUUID()
        publish(command(good, "e2e-$good@example.test"))
        await("the refused row") { log.statusOf(bad)?.code == "refused" }
        await("the good message to be sent") { log.statusOf(good)?.code == "sent" }
        mailpitCount("e2e-$bad@example.test") shouldBe 0
    }

    @Test
    fun `a malformed payload is dropped without stopping the consumer`() {
        publisher.publish(subject, "malformed-" + UUID.randomUUID(), "{not json".toByteArray())
        val good = "e2e-after-malformed-" + UUID.randomUUID()
        publish(command(good, "e2e-$good@example.test"))
        await("the good message to be sent") { log.statusOf(good)?.code == "sent" }
    }

    @Test
    fun `the contract constants are what the design says`() {
        NotifyContract.STREAM shouldBe "NOTIFY"
        NotifyContract.EMAIL_REQUESTED shouldBe "notify.email.requested"
        NotifyContract.RETENTION shouldBe Duration.ofHours(24)
    }
}
