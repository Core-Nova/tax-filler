package bg.taxfiller.identity

import bg.taxfiller.identity.config.IdentityProperties
import bg.taxfiller.identity.event.NotifyVerificationNotifier
import bg.taxfiller.identity.event.OutboxEmailChannel
import bg.taxfiller.identity.model.AcceptedLegalVersions
import bg.taxfiller.identity.model.ConsentCatalogue
import bg.taxfiller.identity.service.UserService
import bg.taxfiller.messaging.EmailRequested
import bg.taxfiller.messaging.NotifyContract
import bg.taxfiller.messaging.OutboxStore
import com.fasterxml.jackson.databind.ObjectMapper
import io.kotest.matchers.collections.shouldHaveSize
import io.kotest.matchers.nulls.shouldBeNull
import io.kotest.matchers.shouldBe
import io.kotest.matchers.string.shouldContain
import io.kotest.matchers.string.shouldNotContain
import io.kotest.matchers.string.shouldStartWith
import org.junit.jupiter.api.Test
import org.springframework.beans.factory.annotation.Autowired
import org.springframework.beans.factory.annotation.Qualifier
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

/** The verification email is requested through the notify command (stored in the identity outbox), with the resend limits in front of it. */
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

    @Autowired lateinit var catalogue: ConsentCatalogue

    @Autowired lateinit var users: UserService

    @Autowired
    @Qualifier("identityOutboxStore")
    lateinit var outbox: OutboxStore

    private fun register(email: String) =
        mvc
            .post("/v1/users") {
                contentType = MediaType.APPLICATION_JSON
                content = json.writeValueAsString(mapOf("email" to email, "password" to "correct horse battery"))
            }.andExpect { status { isAccepted() } }

    private fun registerAccepting(email: String) =
        mvc
            .post("/v1/users") {
                contentType = MediaType.APPLICATION_JSON
                content =
                    json.writeValueAsString(
                        mapOf("email" to email, "password" to "correct horse battery", "acceptTerms" to true, "channel" to "web"),
                    )
            }.andExpect { status { isAccepted() } }

    /** What a sign-up accepts today: the versions in force of the two documents the consent purposes name. */
    private fun versionsInForce(): AcceptedLegalVersions {
        val purposes = catalogue.purposes()
        val terms = purposes.single { it.document?.key == "terms" }.currentVersion
        val privacy = purposes.single { it.document?.key == "privacy" }.currentVersion
        return AcceptedLegalVersions("terms", terms, "privacy", privacy)
    }

    private val accepted = AcceptedLegalVersions("terms", "2027-01", "privacy", "2027-02")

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
    fun `a sign-up that accepted the terms names the accepted versions in the verification email (V15)`() {
        val email = newEmail()
        registerAccepting(email)
        sentTo(email).single().accepted shouldBe versionsInForce()
    }

    @Test
    fun `an account with no recorded consent gets the email without the versions (V15)`() {
        val email = newEmail()
        register(email)
        sentTo(email).single().accepted.shouldBeNull()
    }

    @Test
    fun `a repeated sign-up and the admin resend name the versions that account accepted (V15)`() {
        val email = newEmail()
        registerAccepting(email)
        clock.advance(Duration.ofSeconds(61))
        register(email)
        clock.advance(Duration.ofSeconds(61))
        val userId = sentTo(email).first().userId
        users.resendVerification(userId, email)
        sentTo(email).map { it.reason } shouldBe listOf("user.registered", "verification.resent", "verification.resent")
        sentTo(email).forEach { it.accepted shouldBe versionsInForce() }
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

    @Test
    fun `the command has the agreed shape`() {
        val sent = CopyOnWriteArrayList<EmailRequested>()
        val real = NotifyVerificationNotifier({ _, command -> sent.add(command) }, props)
        val userId = UUID.randomUUID()

        real.requestVerification(userId, "a@example.test", "http://localhost:8082/verify-email?token=t", "user.registered")

        val command = sent.single()
        command.template shouldBe "verify_email"
        command.locale shouldBe "bg"
        command.recipient.userId shouldBe userId
        command.params shouldBe mapOf("link" to "http://localhost:8082/verify-email?token=t")
        command.reason shouldBe "user.registered"
        UUID.fromString(command.messageId)
    }

    @Test
    fun `with accepted versions the command adds each version and a link to its public text (V15)`() {
        val sent = CopyOnWriteArrayList<EmailRequested>()
        val real = NotifyVerificationNotifier({ _, command -> sent.add(command) }, props)

        real.requestVerification(
            UUID.randomUUID(),
            "a@example.test",
            "http://localhost:8082/verify-email?token=t",
            "user.registered",
            accepted,
        )

        val command = sent.single()
        command.template shouldBe "verify_email"
        command.params shouldBe
            mapOf(
                "link" to "http://localhost:8082/verify-email?token=t",
                "terms_version" to "2027-01",
                "terms_link" to "${props.publicBaseUrl}/legal/terms",
                "privacy_version" to "2027-02",
                "privacy_link" to "${props.publicBaseUrl}/legal/privacy",
            )
        command.reason shouldBe "user.registered"
    }

    @Test
    fun `the command is stored in the outbox with the caller's transaction only (OP18)`() {
        val real = NotifyVerificationNotifier(OutboxEmailChannel(outbox, json, clock), props)
        val tx = TransactionTemplate(txManager)
        val kept = UUID.randomUUID()
        val dropped = UUID.randomUUID()

        val bare = UUID.randomUUID()
        tx.executeWithoutResult {
            real.requestVerification(kept, "a@example.test", "http://localhost:8082/verify-email?token=t", "user.registered", accepted)
            real.requestVerification(bare, "c@example.test", "http://localhost:8082/verify-email?token=v", "user.registered")
        }
        tx.executeWithoutResult {
            real.requestVerification(dropped, "b@example.test", "http://localhost:8082/verify-email?token=u", "user.registered", accepted)
            it.setRollbackOnly()
        }

        rowsFor(kept) shouldHaveSize 1
        rowsFor(kept).single() shouldContain "\"terms_version\": \"2027-01\""
        rowsFor(kept).single() shouldContain "/legal/privacy"
        rowsFor(bare).single() shouldNotContain "terms_version"
        rowsFor(dropped) shouldHaveSize 0
    }

    private fun rowsFor(userId: UUID): List<String> =
        jdbc
            .sql("select payload::text from outbox_event where subject = ? and payload->'recipient'->>'userId' = ?")
            .params(NotifyContract.EMAIL_REQUESTED, userId.toString())
            .query(String::class.java)
            .list()
}
