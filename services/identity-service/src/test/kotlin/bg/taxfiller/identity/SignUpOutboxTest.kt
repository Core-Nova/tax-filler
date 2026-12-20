package bg.taxfiller.identity

import bg.taxfiller.identity.config.SpringTransactionRunner
import bg.taxfiller.identity.service.UserService
import bg.taxfiller.messaging.CommandPublisher
import bg.taxfiller.messaging.EmailRequested
import bg.taxfiller.messaging.NotifyContract
import bg.taxfiller.messaging.OutboxRelay
import bg.taxfiller.messaging.OutboxStore
import com.fasterxml.jackson.databind.ObjectMapper
import com.fasterxml.jackson.module.kotlin.readValue
import io.kotest.matchers.collections.shouldBeEmpty
import io.kotest.matchers.collections.shouldHaveSize
import io.kotest.matchers.shouldBe
import io.kotest.matchers.string.shouldStartWith
import org.junit.jupiter.api.Test
import org.springframework.beans.factory.annotation.Autowired
import org.springframework.beans.factory.annotation.Qualifier
import org.springframework.boot.test.autoconfigure.web.servlet.AutoConfigureMockMvc
import org.springframework.boot.test.context.SpringBootTest
import org.springframework.http.MediaType
import org.springframework.jdbc.core.simple.JdbcClient
import org.springframework.test.context.DynamicPropertyRegistry
import org.springframework.test.context.DynamicPropertySource
import org.springframework.test.web.servlet.MockMvc
import org.springframework.test.web.servlet.post
import org.springframework.transaction.PlatformTransactionManager
import org.springframework.transaction.support.TransactionTemplate
import java.sql.Timestamp
import java.time.Clock
import java.time.Duration
import java.time.ZoneOffset
import java.util.UUID
import java.util.concurrent.CopyOnWriteArrayList

/**
 * OP18: sign-up with the real notifier wiring (no capturing notifier) and a NATS address nothing listens on. The
 * verification e-mail command is stored in the identity outbox with the account, so sign-up answers 202 whatever the
 * broker does, and the relay sends the command once the broker takes it.
 */
@SpringBootTest(properties = ["taxfiller.identity.nats-url=nats://127.0.0.1:1"])
@AutoConfigureMockMvc
class SignUpOutboxTest {
    companion object {
        @JvmStatic
        @DynamicPropertySource
        fun database(registry: DynamicPropertyRegistry) {
            registry.add("spring.datasource.url") { TestDatabase.url }
            registry.add("spring.flyway.default-schema") { TestDatabase.schema }
        }

        const val PASSWORD = "correct horse battery"
        const val RELAY_ROUNDS = 40
    }

    @Autowired lateinit var mvc: MockMvc

    @Autowired lateinit var json: ObjectMapper

    @Autowired lateinit var jdbc: JdbcClient

    @Autowired lateinit var users: UserService

    @Autowired lateinit var txManager: PlatformTransactionManager

    @Autowired
    @Qualifier("identityOutboxStore")
    lateinit var outbox: OutboxStore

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

    private class Failing : CommandPublisher {
        override fun publish(
            subject: String,
            messageId: String,
            data: ByteArray,
        ) = error("nats is away")
    }

    private data class Row(
        val id: UUID,
        val payload: String,
        val published: Boolean,
        val nextAttemptAt: Timestamp,
    )

    private fun newEmail() = "outbox-${UUID.randomUUID().toString().take(8)}@example.test"

    private fun signUp(email: String) =
        mvc.post("/v1/users") {
            contentType = MediaType.APPLICATION_JSON
            content = json.writeValueAsString(mapOf("email" to email, "password" to PASSWORD))
        }

    private fun emailRows(email: String): List<Row> =
        jdbc
            .sql(
                "select id, payload::text, published_at is not null, next_attempt_at from outbox_event " +
                    "where subject = ? and payload->'recipient'->>'email' = ?",
            ).params(NotifyContract.EMAIL_REQUESTED, email)
            .query { rs, _ -> Row(rs.getObject(1, UUID::class.java), rs.getString(2), rs.getBoolean(3), rs.getTimestamp(4)) }
            .list()

    /** A clock an hour past [row]'s next attempt, so the relay finds it due whatever backoff an earlier pass set. */
    private fun dueClock(row: Row): Clock = Clock.fixed(row.nextAttemptAt.toInstant().plus(Duration.ofHours(1)), ZoneOffset.UTC)

    private fun relay(
        publisher: CommandPublisher,
        clock: Clock,
    ) = OutboxRelay(outbox, publisher, SpringTransactionRunner(TransactionTemplate(txManager)), clock)

    @Test
    fun `sign-up answers 202 and stores the verification command in the outbox while NATS is away`() {
        val email = newEmail()
        signUp(email).andExpect { status { isAccepted() } }

        val row = emailRows(email).single()
        row.published shouldBe false
        val command = json.readValue<EmailRequested>(row.payload)
        command.messageId shouldBe row.id.toString()
        command.template shouldBe "verify_email"
        command.reason shouldBe "user.registered"
        command.params.getValue("link") shouldStartWith "http://localhost:8082/verify-email?token="
        val userId =
            jdbc
                .sql("select id from app_user where email = ?")
                .param(email)
                .query(UUID::class.java)
                .single()
        command.recipient.userId shouldBe userId
    }

    @Test
    fun `a failed publish keeps the command, a later pass sends it once with the row id as message id`() {
        val email = newEmail()
        signUp(email).andExpect { status { isAccepted() } }
        val stored = emailRows(email).single()

        relay(Failing(), dueClock(stored)).runOnce() shouldBe 0
        emailRows(email).single().published shouldBe false

        val rec = Recording()
        val later = relay(rec, dueClock(emailRows(email).single()))
        repeat(RELAY_ROUNDS) { later.runOnce() } // other tests of this JVM left rows in the same schema
        val mine = rec.published.filter { it.second == stored.id.toString() }
        mine shouldHaveSize 1
        mine.single().first shouldBe NotifyContract.EMAIL_REQUESTED
        json.readValue<EmailRequested>(mine.single().third).messageId shouldBe stored.id.toString()
        emailRows(email).single().published shouldBe true

        later.runOnce()
        rec.published.filter { it.second == stored.id.toString() } shouldHaveSize 1
    }

    @Test
    fun `a rolled-back sign-up stores no command and the relay publishes nothing for it`() {
        val email = newEmail()
        TransactionTemplate(txManager).executeWithoutResult {
            users.register(email, PASSWORD)
            emailRows(email) shouldHaveSize 1 // visible inside the transaction
            it.setRollbackOnly()
        }
        emailRows(email).shouldBeEmpty()

        val rec = Recording()
        val databaseNow =
            jdbc
                .sql("select now()")
                .query(Timestamp::class.java)
                .single()
        val relay = relay(rec, Clock.fixed(databaseNow.toInstant().plus(Duration.ofHours(1)), ZoneOffset.UTC))
        repeat(RELAY_ROUNDS) { relay.runOnce() }
        rec.published.filter { it.third.contains(email) }.shouldBeEmpty()
    }
}
