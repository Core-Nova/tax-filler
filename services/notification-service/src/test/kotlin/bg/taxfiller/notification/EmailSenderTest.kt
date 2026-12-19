package bg.taxfiller.notification

import bg.taxfiller.notification.client.EmailSender
import bg.taxfiller.notification.client.LogOnlyEmailSender
import bg.taxfiller.notification.client.RetryingEmailSender
import bg.taxfiller.notification.client.SmtpEmailSender
import bg.taxfiller.notification.model.OutgoingEmail
import com.fasterxml.jackson.databind.ObjectMapper
import io.kotest.assertions.throwables.shouldThrow
import io.kotest.matchers.collections.shouldContainExactly
import io.kotest.matchers.shouldBe
import io.kotest.matchers.string.shouldNotBeBlank
import org.junit.jupiter.api.Test
import org.springframework.mail.javamail.JavaMailSenderImpl
import java.net.URI
import java.net.URLEncoder
import java.net.http.HttpClient
import java.net.http.HttpRequest
import java.net.http.HttpResponse
import java.time.Duration
import java.util.UUID

/** One contract, run against every [EmailSender]: it returns a provider id and does not throw for a good message. */
abstract class EmailSenderContract {
    abstract fun sender(): EmailSender

    protected fun email(to: String = "contract-${UUID.randomUUID()}@example.test") = OutgoingEmail(to, "Тема", "<p>Здравей</p>", "Здравей")

    @Test
    fun `returns a provider id`() {
        sender().send(email()).shouldNotBeBlank()
    }
}

class LogOnlyEmailSenderTest : EmailSenderContract() {
    override fun sender(): EmailSender = LogOnlyEmailSender()
}

/** Talks to the Mailpit from `pnpm infra:up` (SMTP 1025, API 8025). */
class SmtpEmailSenderTest : EmailSenderContract() {
    private fun smtp() =
        SmtpEmailSender(
            JavaMailSenderImpl().apply {
                host = "localhost"
                port = 1025
                defaultEncoding = "UTF-8"
            },
            "Tax Filler <no-reply@taxfiller.localhost>",
        )

    override fun sender(): EmailSender = smtp()

    @Test
    fun `the message arrives in Mailpit with both parts and the Bulgarian subject intact`() {
        val to = "smtp-${UUID.randomUUID()}@example.test"
        smtp().send(OutgoingEmail(to, "Потвърдете имейла си", "<p>html</p>", "plain"))
        val body = ObjectMapper().readTree(mailpitMessage(to))
        body["Subject"].asText() shouldBe "Потвърдете имейла си"
        body["HTML"].asText() shouldBe "<p>html</p>"
        body["Text"].asText().trim() shouldBe "plain"
    }

    @Test
    fun `extra headers such as List-Unsubscribe are set on the message`() {
        val to = "smtp-${UUID.randomUUID()}@example.test"
        val headers =
            mapOf(
                "List-Unsubscribe" to "<https://notify.taxfiller.test/v1/email/unsubscribe/abc.def>",
                "List-Unsubscribe-Post" to "List-Unsubscribe=One-Click",
            )
        smtp().send(OutgoingEmail(to, "Тема", "<p>html</p>", "plain", headers = headers))
        val received = ObjectMapper().readTree(mailpitHeaders(to))
        received["List-Unsubscribe"][0].asText() shouldBe headers.getValue("List-Unsubscribe")
        received["List-Unsubscribe-Post"][0].asText() shouldBe headers.getValue("List-Unsubscribe-Post")
    }

    private fun get(path: String): String =
        HttpClient
            .newHttpClient()
            .send(HttpRequest.newBuilder(URI("http://localhost:8025$path")).build(), HttpResponse.BodyHandlers.ofString())
            .body()

    private fun mailpitHeaders(to: String): String {
        repeat(20) {
            val list = get("/api/v1/search?query=" + URLEncoder.encode("to:$to", "UTF-8"))
            val id = Regex("\"ID\":\"([^\"]+)\"").find(list)?.groupValues?.get(1)
            if (id != null) return get("/api/v1/message/$id/headers")
            Thread.sleep(250) // test-quality: allow-sleep polls the real Mailpit/NATS container until the message arrives
        }
        error("message did not reach Mailpit")
    }

    private fun mailpitMessage(to: String): String {
        repeat(20) {
            val list = get("/api/v1/search?query=" + URLEncoder.encode("to:$to", "UTF-8"))
            val id = Regex("\"ID\":\"([^\"]+)\"").find(list)?.groupValues?.get(1)
            if (id != null) return get("/api/v1/message/$id")
            Thread.sleep(250) // test-quality: allow-sleep polls the real Mailpit/NATS container until the message arrives
        }
        error("message did not reach Mailpit")
    }
}

class RetryingEmailSenderTest {
    private class Flaky(
        private var failures: Int,
    ) : EmailSender {
        var calls = 0

        override fun send(email: OutgoingEmail): String {
            calls += 1
            if (failures-- > 0) error("down")
            return "ok"
        }
    }

    private val mail = OutgoingEmail("a@example.test", "s", "<p>h</p>", "t")

    @Test
    fun `retries with doubling waits until it works`() {
        val waits = mutableListOf<Duration>()
        val flaky = Flaky(2)
        RetryingEmailSender(flaky, 3, Duration.ofMillis(100)) { waits.add(it) }.send(mail) shouldBe "ok"
        flaky.calls shouldBe 3
        waits.shouldContainExactly(Duration.ofMillis(100), Duration.ofMillis(200))
    }

    @Test
    fun `gives up after the last attempt and rethrows`() {
        val flaky = Flaky(10)
        shouldThrow<IllegalStateException> { RetryingEmailSender(flaky, 3, Duration.ofMillis(1)) { }.send(mail) }
        flaky.calls shouldBe 3
    }
}
