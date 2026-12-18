package bg.taxfiller.identity

import bg.taxfiller.identity.config.SpringTransactionRunner
import bg.taxfiller.identity.model.Base32
import bg.taxfiller.identity.model.Totp
import bg.taxfiller.identity.service.SecondFactorService
import bg.taxfiller.identity.service.TotpEnrolmentService
import bg.taxfiller.identity.service.UserService
import bg.taxfiller.messaging.CommandPublisher
import bg.taxfiller.messaging.OutboxRelay
import bg.taxfiller.messaging.OutboxStore
import io.kotest.matchers.collections.shouldContain
import io.kotest.matchers.collections.shouldHaveSize
import io.kotest.matchers.shouldBe
import io.kotest.matchers.string.shouldNotContain
import org.junit.jupiter.api.Test
import org.springframework.beans.factory.annotation.Autowired
import org.springframework.beans.factory.annotation.Qualifier
import org.springframework.http.MediaType
import org.springframework.security.test.web.servlet.request.SecurityMockMvcRequestPostProcessors.csrf
import org.springframework.test.web.servlet.post
import org.springframework.transaction.PlatformTransactionManager
import org.springframework.transaction.support.TransactionTemplate
import java.time.Duration
import java.util.UUID
import java.util.concurrent.CopyOnWriteArrayList

/** user.registered, user.verified and login failures go through the transactional outbox (D17). */
class UsageEventsTest : IdentityTestBase() {
    @Autowired lateinit var txManager: PlatformTransactionManager

    @Autowired lateinit var users: UserService

    @Autowired lateinit var secondFactor: SecondFactorService

    @Autowired lateinit var enrolment: TotpEnrolmentService

    @Autowired
    @Qualifier("identityOutboxStore")
    lateinit var outboxStore: OutboxStore

    private fun verify(token: String) =
        mvc.post("/v1/users/verify") {
            contentType = MediaType.APPLICATION_JSON
            content = json.writeValueAsString(mapOf("token" to token))
        }

    private fun register(email: String) =
        mvc.post("/v1/users") {
            contentType = MediaType.APPLICATION_JSON
            content = json.writeValueAsString(mapOf("email" to email, "password" to PASSWORD))
        }

    private fun rows(
        subject: String,
        userId: UUID,
    ): List<String> =
        jdbc
            .sql("select payload::text from outbox_event where subject = ? and payload->>'userId' = ?")
            .params(subject, userId.toString())
            .query(String::class.java)
            .list()

    private fun count(subject: String): Int =
        jdbc
            .sql("select count(*) from outbox_event where subject = ?")
            .param(subject)
            .query(Int::class.java)
            .single()

    private fun badLogin(
        email: String,
        password: String = "not the password",
    ) = mvc.post("/login") {
        with(csrf())
        param("username", email)
        param("password", password)
    }

    private fun failures(userId: UUID?): List<String> =
        jdbc
            .sql("select payload::text from outbox_event where subject = 'user.login_failed' and payload->>'userId' is not distinct from ?")
            .param(userId?.toString())
            .query(String::class.java)
            .list()

    @Test
    fun `registration writes user registered to the outbox once, a repeated registration does not`() {
        val email = newEmail()
        repeat(2) { register(email) }
        val payloads = rows("user.registered", userId(email))
        payloads shouldHaveSize 1
        val event = json.readTree(payloads.single())
        event["eventId"].asText().isNotBlank() shouldBe true
        event["occurredAt"].asText().isNotBlank() shouldBe true
        payloads.single() shouldNotContain "@"
    }

    @Test
    fun `the first use of a verification link writes user verified, a second link does not`() {
        val email = newEmail()
        register(email)
        val first = notifier.tokenFor(email)
        clock.advance(Duration.ofSeconds(61))
        register(email)
        val second = notifier.tokenFor(email)

        verify(first)
        verify(first) // used link: refused, no event
        verify(second) // second link after verification: no second event
        rows("user.verified", userId(email)) shouldHaveSize 1
    }

    @Test
    fun `nothing is written when the registering transaction rolls back`() {
        val before = count("user.registered")
        val email = newEmail()
        TransactionTemplate(txManager).executeWithoutResult {
            users.register(email, PASSWORD)
            count("user.registered") shouldBe before + 1 // visible inside the transaction
            it.setRollbackOnly()
        }
        count("user.registered") shouldBe before
        jdbc
            .sql("select count(*) from app_user where email = ?")
            .param(email)
            .query(Int::class.java)
            .single() shouldBe 0
    }

    private companion object {
        const val RELAY_ROUNDS = 40
    }

    private class Recording : CommandPublisher {
        val published = CopyOnWriteArrayList<Triple<String, String, String>>()

        override fun publish(
            subject: String,
            messageId: String,
            data: ByteArray,
        ) {
            published.add(Triple(subject, messageId, String(data)))
        }
    }

    @Test
    fun `the relay publishes the rows with the contract subject and the row id as message id`() {
        val email = newEmail()
        register(email)
        val id = userId(email)
        val rowId =
            jdbc
                .sql("select id from outbox_event where subject = 'user.registered' and payload->>'userId' = ?")
                .param(id.toString())
                .query(UUID::class.java)
                .single()
        val rec = Recording()
        val relay =
            OutboxRelay(outboxStore, rec, SpringTransactionRunner(TransactionTemplate(txManager)), clock)
        repeat(RELAY_ROUNDS) { relay.runOnce() } // other tests left rows in the same schema
        val mine = rec.published.filter { it.third.contains(id.toString()) }
        mine shouldHaveSize 1
        mine.single().first shouldBe "user.registered"
        mine.single().second shouldBe rowId.toString()
        json.readTree(mine.single().third)["eventId"].asText() shouldBe rowId.toString()
        relay.runOnce()
        rec.published.filter { it.third.contains(id.toString()) } shouldHaveSize 1
    }

    @Test
    fun `a wrong password publishes login failed with the account id and a reason, and no personal data`() {
        val (id, email) = createUser()
        badLogin(email, "this is not the password")
        val payloads = failures(id)
        payloads shouldHaveSize 1
        val event = json.readTree(payloads.single())
        event["reason"].asText() shouldBe "bad_credentials"
        event["method"].asText() shouldBe "password"
        event["userId"].asText() shouldBe id.toString()
        event["eventId"].asText().isNotBlank() shouldBe true
        payloads.single() shouldNotContain "@"
        payloads.single() shouldNotContain email.substringBefore('@')
        payloads.single() shouldNotContain "this is not the password"
        event
            .fieldNames()
            .asSequence()
            .toList()
            .sorted() shouldBe listOf("eventId", "method", "occurredAt", "reason", "userId")
    }

    @Test
    fun `an unknown address publishes login failed without a user id and without the typed address`() {
        val typed = "nobody-${UUID.randomUUID().toString().take(8)}@example.test"
        val before = failures(null).size
        badLogin(typed)
        val payloads = failures(null)
        payloads shouldHaveSize before + 1
        payloads.forEach { it shouldNotContain typed.substringBefore('@') }
        json.readTree(payloads.last())["reason"].asText() shouldBe "bad_credentials"
    }

    /** How often each reason was published. Counted, not listed: the rows have one time (a still clock) and no order. */
    private fun reasonsOf(userId: UUID): Map<String, Int> = failures(userId).groupingBy { json.readTree(it)["reason"].asText() }.eachCount()

    @Test
    fun `a locked account publishes login failed with reason locked`() {
        val (id, email) = createUser()
        repeat(5) { badLogin(email) }
        reasonsOf(id) shouldBe mapOf("bad_credentials" to 5)
        badLogin(email, PASSWORD) // right password, but the account is locked
        reasonsOf(id) shouldBe mapOf("bad_credentials" to 5, "locked" to 1)
    }

    @Test
    fun `a wrong second-factor code publishes login failed with reason mfa_failed`() {
        val (id, _) = createUser()
        val secret = enrolment.begin(id).secret
        secondFactor.activate(id, Totp.code(Base32.decode(secret), Totp.stepAt(clock.instant())))
        clock.advance(Duration.ofSeconds(Totp.STEP_SECONDS))
        secondFactor.verify(id, "000000")
        val reasons = failures(id).map { json.readTree(it)["reason"].asText() }
        reasons shouldContain "mfa_failed"
        failures(id).forEach { it shouldNotContain "000000" }
    }

    @Test
    fun `a successful sign-in publishes nothing`() {
        val (id, email) = createUser()
        mvc.post("/login") {
            with(csrf())
            param("username", email)
            param("password", PASSWORD)
        }
        failures(id) shouldHaveSize 0
    }
}
