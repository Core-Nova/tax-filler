package bg.taxfiller.identity

import bg.taxfiller.identity.config.IdentityProperties
import bg.taxfiller.identity.event.NotifyVerificationNotifier
import bg.taxfiller.messaging.CommandPublisher
import bg.taxfiller.messaging.EmailRequested
import bg.taxfiller.messaging.NotifyContract
import com.fasterxml.jackson.databind.ObjectMapper
import com.fasterxml.jackson.module.kotlin.readValue
import io.kotest.matchers.collections.shouldHaveSize
import io.kotest.matchers.shouldBe
import io.kotest.matchers.string.shouldStartWith
import org.junit.jupiter.api.Test
import org.springframework.beans.factory.annotation.Autowired
import org.springframework.boot.test.autoconfigure.web.servlet.AutoConfigureMockMvc
import org.springframework.boot.test.context.SpringBootTest
import org.springframework.context.annotation.Import
import org.springframework.http.MediaType
import org.springframework.jdbc.core.simple.JdbcClient
import org.springframework.test.context.DynamicPropertyRegistry
import org.springframework.test.context.DynamicPropertySource
import org.springframework.test.web.servlet.MockMvc
import org.springframework.test.web.servlet.post
import org.springframework.transaction.PlatformTransactionManager
import org.springframework.transaction.support.TransactionTemplate
import java.time.Duration
import java.util.UUID
import java.util.concurrent.CopyOnWriteArrayList

/** The verification email is requested through the notify command, with the resend limits in front of it. */
@SpringBootTest(properties = ["taxfiller.identity.default-locale=bg"])
@AutoConfigureMockMvc
@Import(TestBeans::class)
class VerificationEmailTest {
    companion object {
        @JvmStatic
        @DynamicPropertySource
        fun database(registry: DynamicPropertyRegistry) {
            registry.add("spring.datasource.url") { TestDatabase.url }
            registry.add("spring.flyway.default-schema") { TestDatabase.schema }
        }
    }

    @Autowired lateinit var mvc: MockMvc

    @Autowired lateinit var notifier: CapturingNotifier

    @Autowired lateinit var clock: MutableClock

    @Autowired lateinit var json: ObjectMapper

    @Autowired lateinit var jdbc: JdbcClient

    @Autowired lateinit var props: IdentityProperties

    @Autowired lateinit var txManager: PlatformTransactionManager

    private fun register(email: String) =
        mvc
            .post("/v1/users") {
                contentType = MediaType.APPLICATION_JSON
                content = json.writeValueAsString(mapOf("email" to email, "password" to "correct horse battery"))
            }.andExpect { status { isAccepted() } }

    private fun newEmail() = "verify-${UUID.randomUUID().toString().take(8)}@example.test"

    private fun sentTo(email: String) = notifier.sent.filter { it.email == email }

    @Test
    fun `registration requests one verification email with the link and the user id`() {
        val email = newEmail()
        register(email)
        val sent = sentTo(email).single()
        sent.reason shouldBe "user.registered"
        sent.link shouldStartWith "${props.publicBaseUrl}/verify-email?token="
        val userId =
            jdbc
                .sql("select id from app_user where lower(email) = ?")
                .param(email)
                .query(UUID::class.java)
                .single()
        sent.userId shouldBe userId
    }

    @Test
    fun `a resend within a minute is not sent, after a minute it is`() {
        val email = newEmail()
        register(email)
        register(email)
        sentTo(email) shouldHaveSize 1

        clock.advance(Duration.ofSeconds(61))
        register(email)
        sentTo(email).map { it.reason } shouldBe listOf("user.registered", "verification.resent")
    }

    @Test
    fun `at most five links a day per account, and the day window slides`() {
        val email = newEmail()
        repeat(8) {
            register(email)
            clock.advance(Duration.ofMinutes(2))
        }
        sentTo(email) shouldHaveSize 5

        clock.advance(Duration.ofHours(24))
        register(email)
        sentTo(email) shouldHaveSize 6
    }

    @Test
    fun `the answer is the same whether or not a link was sent`() {
        val email = newEmail()
        val first = register(email).andReturn().response.contentAsString
        val limited = register(email).andReturn().response.contentAsString
        limited shouldBe first
    }

    private class RecordingPublisher : CommandPublisher {
        val published = CopyOnWriteArrayList<Pair<String, ByteArray>>()

        override fun publish(
            subject: String,
            messageId: String,
            data: ByteArray,
        ) {
            published.add(subject to data)
        }
    }

    private class FailingPublisher : CommandPublisher {
        override fun publish(
            subject: String,
            messageId: String,
            data: ByteArray,
        ) = error("nats is away")
    }

    @Test
    fun `the command has the agreed shape and is published after commit only`() {
        val publisher = RecordingPublisher()
        val real = NotifyVerificationNotifier(publisher, json, props)
        val userId = UUID.randomUUID()
        val tx = TransactionTemplate(txManager)

        tx.executeWithoutResult {
            real.requestVerification(userId, "a@example.test", "http://localhost:8082/verify-email?token=t", "user.registered")
            publisher.published shouldHaveSize 0
        }
        publisher.published shouldHaveSize 1
        val (subject, data) = publisher.published.single()
        subject shouldBe NotifyContract.EMAIL_REQUESTED
        val command = json.readValue<EmailRequested>(data)
        command.template shouldBe "verify_email"
        command.locale shouldBe "bg"
        command.recipient.userId shouldBe userId
        command.params shouldBe mapOf("link" to "http://localhost:8082/verify-email?token=t")
        command.reason shouldBe "user.registered"
        UUID.fromString(command.messageId)

        tx.executeWithoutResult {
            real.requestVerification(userId, "b@example.test", "http://localhost:8082/verify-email?token=u", "user.registered")
            it.setRollbackOnly()
        }
        publisher.published shouldHaveSize 1
    }

    @Test
    fun `a publish failure does not break registration`() {
        val real = NotifyVerificationNotifier(FailingPublisher(), json, props)
        real.requestVerification(UUID.randomUUID(), "c@example.test", "http://localhost:8082/verify-email?token=t", "user.registered")
    }
}
