package bg.taxfiller.notification

import bg.taxfiller.notification.model.EmailDeliveryException
import bg.taxfiller.notification.model.EmailRequest
import bg.taxfiller.notification.repository.MessageLogRepository
import bg.taxfiller.notification.service.EmailDispatchService
import io.kotest.assertions.throwables.shouldThrow
import io.kotest.matchers.collections.shouldHaveSize
import io.kotest.matchers.shouldBe
import io.kotest.matchers.string.shouldContain
import io.kotest.matchers.string.shouldNotContain
import org.junit.jupiter.api.Test
import org.springframework.beans.factory.annotation.Autowired
import org.springframework.boot.test.context.SpringBootTest
import org.springframework.context.annotation.Import
import org.springframework.jdbc.core.simple.JdbcClient
import org.springframework.test.context.DynamicPropertyRegistry
import org.springframework.test.context.DynamicPropertySource
import java.util.UUID

@SpringBootTest(properties = ["taxfiller.notification.nats.enabled=false"])
@Import(TestBeans::class)
class EmailDispatchServiceTest {
    companion object {
        @JvmStatic
        @DynamicPropertySource
        fun database(registry: DynamicPropertyRegistry) {
            registry.add("spring.datasource.url") { TestDatabase.url }
            registry.add("spring.flyway.default-schema") { TestDatabase.schema }
        }
    }

    @Autowired lateinit var service: EmailDispatchService

    @Autowired lateinit var sender: CapturingEmailSender

    @Autowired lateinit var log: MessageLogRepository

    @Autowired lateinit var jdbc: JdbcClient

    @Autowired lateinit var delivery: CapturingDeliveryEvents

    private fun request(
        id: String = "msg-" + UUID.randomUUID(),
        template: String = "verify_email",
        email: String = "dispatch-${UUID.randomUUID()}@example.test",
        params: Map<String, String> = mapOf("link" to "https://app.taxfiller.localhost/verify-email?token=abc"),
    ) = EmailRequest(id, template, "bg", UUID.randomUUID(), email, params, "user.registered")

    @Test
    fun `sends a verification email and logs it without the address or body`() {
        val req = request()
        service.handle(req)

        val mail = sender.to(req.email).single()
        mail.subject shouldBe "Потвърдете имейла си"
        mail.text shouldContain "token=abc"

        val row = log.find(req.messageId)!!
        row.status shouldBe "sent"
        row.providerId shouldBe "captured-${sender.sent.size}"
        row.recipientUserId shouldBe req.userId
        row.template shouldBe "verify_email"
        // the log row, as one string, holds neither the address nor any copy
        val dump =
            jdbc
                .sql(
                    "select m::text from message_log m where message_id = ?",
                ).param(req.messageId)
                .query(String::class.java)
                .single()
        dump shouldNotContain req.email
        dump shouldNotContain "token=abc"
        dump shouldNotContain "Потвърд"
    }

    @Test
    fun `a repeated message id sends once`() {
        val req = request()
        service.handle(req)
        service.handle(req)
        service.handle(req)
        sender.to(req.email) shouldHaveSize 1
    }

    @Test
    fun `an unknown template is refused for good`() {
        val req = request(template = "tax_return_summary")
        service.handle(req)
        sender.to(req.email) shouldHaveSize 0
        log.find(req.messageId)!!.let {
            it.status shouldBe "refused"
            it.failure shouldBe "unknown_template"
        }
        service.handle(req) // a redelivery is still harmless
        sender.to(req.email) shouldHaveSize 0
    }

    @Test
    fun `a param outside the allowed list is refused`() {
        val req = request(params = mapOf("link" to "https://app.taxfiller.localhost/x", "amount" to "1200.00"))
        service.handle(req)
        sender.to(req.email) shouldHaveSize 0
        log.find(req.messageId)!!.failure shouldBe "param_not_allowed"
    }

    @Test
    fun `a bad recipient and a bad locale are refused`() {
        val badRecipient = request(email = "a@example.test, b@example.test")
        service.handle(badRecipient)
        log.find(badRecipient.messageId)!!.failure shouldBe "invalid_recipient"

        val badLocale = request().copy(locale = "de")
        service.handle(badLocale)
        log.find(badLocale.messageId)!!.failure shouldBe "unsupported_locale"
        sender.sent.none { it.to == badRecipient.email || it.to == badLocale.email } shouldBe true
    }

    @Test
    fun `a provider failure is recorded and thrown, and the redelivery sends`() {
        val req = request()
        sender.failuresLeft.set(1)
        shouldThrow<EmailDeliveryException> { service.handle(req) }
        log.find(req.messageId)!!.let {
            it.status shouldBe "failed"
            it.failure shouldBe "IllegalStateException"
        }

        service.handle(req)
        sender.to(req.email) shouldHaveSize 1
        log.find(req.messageId)!!.let {
            it.status shouldBe "sent"
            it.attempts shouldBe 2
        }
    }

    @Test
    fun `giving up marks the message dead and it is not sent afterwards`() {
        val req = request()
        sender.failuresLeft.set(1)
        shouldThrow<EmailDeliveryException> { service.handle(req) }
        service.giveUp(req.messageId)
        log.find(req.messageId)!!.status shouldBe "dead"
        service.handle(req)
        sender.to(req.email) shouldHaveSize 0
    }

    @Test
    fun `welcome and password_changed render with their own params`() {
        val welcome = request(template = "welcome", params = mapOf("first_name" to "Мария", "link" to "https://app.taxfiller.localhost/"))
        val changed =
            request(
                template = "password_changed",
                params =
                    mapOf(
                        "date" to "2026-11-16",
                        "link" to "https://app.taxfiller.localhost/s",
                    ),
            )
        service.handle(welcome)
        service.handle(changed)
        sender.to(welcome.email).single().text shouldContain "Здравей, Мария"
        sender.to(changed.email).single().text shouldContain "16.11.2026"
    }

    @Test
    fun `an accepted message publishes notify email sent with the template only`() {
        val before = delivery.events.size
        val req = request()
        service.handle(req)
        service.handle(req)
        delivery.events.drop(before) shouldBe listOf("notify.email.sent" to "verify_email")
    }

    @Test
    fun `a failed attempt that will be retried publishes nothing, giving up publishes failed once`() {
        val before = delivery.events.size
        val req = request(template = "welcome", params = mapOf("first_name" to "Мария", "link" to "https://app.taxfiller.localhost/"))
        sender.failuresLeft.set(2)
        shouldThrow<EmailDeliveryException> { service.handle(req) }
        delivery.events.size shouldBe before
        shouldThrow<EmailDeliveryException> { service.handle(req) }
        delivery.events.size shouldBe before

        service.giveUp(req.messageId)
        service.giveUp(req.messageId)
        delivery.events.drop(before) shouldBe listOf("notify.email.failed" to "welcome")
    }

    @Test
    fun `a refused message publishes no delivery event`() {
        val before = delivery.events.size
        service.handle(request(template = "no_such_template"))
        delivery.events.size shouldBe before
    }
}
