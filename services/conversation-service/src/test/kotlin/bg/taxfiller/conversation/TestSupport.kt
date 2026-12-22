package bg.taxfiller.conversation

import bg.taxfiller.conversation.model.Caller
import bg.taxfiller.conversation.model.ClientNames
import bg.taxfiller.conversation.model.MailSender
import bg.taxfiller.conversation.model.MailUnavailableException
import bg.taxfiller.conversation.model.OutgoingMail
import bg.taxfiller.conversation.model.ReadableRecord
import bg.taxfiller.conversation.model.RecordReads
import bg.taxfiller.conversation.model.RecordReference
import bg.taxfiller.security.TestTokens
import bg.taxfiller.security.TokenVerifier
import org.springframework.beans.factory.annotation.Qualifier
import org.springframework.boot.test.context.TestConfiguration
import org.springframework.context.annotation.Bean
import org.springframework.context.annotation.Primary
import org.springframework.test.context.DynamicPropertyRegistry
import java.sql.DriverManager
import java.time.Clock
import java.time.Instant
import java.time.ZoneId
import java.time.ZoneOffset
import java.util.Optional
import java.util.UUID
import java.util.concurrent.ConcurrentHashMap
import java.util.concurrent.ConcurrentLinkedQueue
import java.util.concurrent.atomic.AtomicLong

/**
 * Tests run against the PostgreSQL started by `pnpm infra:up` (database `conversation`, created on an older volume by
 * `pnpm vm vm-service-db.sh conversation`), each JVM in its own throwaway schema. Testcontainers is not used: this
 * machine has no Docker engine on the Windows side.
 */
object TestDatabase {
    private const val BASE = "jdbc:postgresql://localhost:5432/conversation"
    private const val USER = "conversation_svc"
    private const val PASSWORD = "dev-service"

    val schema: String = "test_" + System.nanoTime().toString(36)

    val url: String by lazy {
        DriverManager.getConnection(BASE, USER, PASSWORD).use { c ->
            c.createStatement().use { it.execute("create schema \"$schema\"") }
        }
        Runtime.getRuntime().addShutdownHook(
            Thread {
                runCatching {
                    DriverManager.getConnection(BASE, USER, PASSWORD).use { c ->
                        c.createStatement().use { it.execute("drop schema if exists \"$schema\" cascade") }
                    }
                }
            },
        )
        "$BASE?currentSchema=$schema"
    }
}

fun databaseProperties(registry: DynamicPropertyRegistry) {
    registry.add("spring.datasource.url") { TestDatabase.url }
    registry.add("spring.flyway.default-schema") { TestDatabase.schema }
}

/** The test application: NATS consumers and the relay off (tests drive them), the service's flag on. */
const val CONSUMERS_OFF = "taxfiller.conversation.consumers-enabled=false"
const val RELAY_OFF = "taxfiller.conversation.outbox.relay-enabled=false"
const val SEARCH_FEED_ON = "taxfiller.conversation.flags.enabled=firm.conversation,firm.conversation_search"
const val CONVERSATION_ON = "taxfiller.conversation.flags.enabled=firm.conversation"

/** Client feedback (AF43) on as well, for the tests of its own. */
const val FEEDBACK_ON = "taxfiller.conversation.flags.enabled=firm.conversation,firm.feedback"

/** "Ask about this" (AF58, flag `portal.return_documents`) on as well, for the tests of its own. */
const val ABOUT_ON = "taxfiller.conversation.flags.enabled=firm.conversation,portal.return_documents"

/** Absence cover (AF05) on as well, for the tests of its own. */
const val COVER_ON = "taxfiller.conversation.flags.enabled=firm.conversation,firm.absence_cover"

/** The firm inbox tools (AF37) on as well, for the tests of its own. */
const val INBOX_ON = "taxfiller.conversation.flags.enabled=firm.conversation,firm.inbox_tools"

/** Thread states (AF13) on as well, with the inbox tools whose first-reply hours are its response-time target. */
const val STATES_ON = "taxfiller.conversation.flags.enabled=firm.conversation,firm.inbox_tools,firm.thread_states"

/** Live chat (AF15) on as well, for the tests of its own. */
const val LIVE_ON = "taxfiller.conversation.flags.enabled=firm.conversation,firm.live_chat"
const val SWEEP_OFF = "taxfiller.conversation.snooze.sweep-enabled=false"
const val SCHEDULE_OFF = "taxfiller.conversation.mail.schedule-enabled=false"

/** The provider secret the tests sign inbound mail with (made up). */
const val INBOUND_SECRET = "test-inbound-secret-not-real"
const val SECRET_ON = "taxfiller.conversation.inbound.signing-secret=$INBOUND_SECRET"

/** The time every test lives in: a fixed mid-day in June, the same result at any hour and on any date. */
val TEST_NOW: Instant = Instant.parse("2026-06-15T09:00:00Z")

/** The service's clock in tests: starts at [TEST_NOW] and moves on a millisecond at each reading, so records made one after the other differ in time. */
class TickingClock(
    start: Instant,
) : Clock() {
    private val ticks = AtomicLong()
    private val first = start

    override fun getZone(): ZoneId = ZoneOffset.UTC

    override fun withZone(zone: ZoneId): Clock = this

    override fun instant(): Instant = first.plusMillis(ticks.getAndIncrement())
}

@TestConfiguration
class TestBeans {
    @Bean
    @Primary
    fun testClock(): Clock = TickingClock(TEST_NOW)

    @Bean
    fun testTokens() = TestTokens()

    @Bean
    fun tokenVerifier(tokens: TestTokens): TokenVerifier = tokens.verifier()

    /** Other services' records the tests comment on; this service's own records are decided by the real check. */
    @Bean
    @Primary
    fun fakeRecordOwners(
        @Qualifier("recordReads") real: RecordReads,
    ): FakeRecordOwners = FakeRecordOwners(real)

    /** The firm's e-mail goes nowhere in the tests: it is kept for the test to read. */
    @Bean
    @Primary
    fun fakeMailSender(): FakeMailSender = FakeMailSender()

    /** practice-service's names of client groups and entities in the tests (made up). */
    @Bean
    @Primary
    fun fakeClientNames(): FakeClientNames = FakeClientNames()
}

/** The mail the service handed to the mail server; [failing] makes the server refuse (503 `mail_unavailable`). */
class FakeMailSender : MailSender {
    val sent = ConcurrentLinkedQueue<OutgoingMail>()

    @Volatile var failing = false

    /** The server takes the mail, then the caller fails (a crash or a lost commit after the hand-over). */
    @Volatile var failAfterAccept = false

    /** How long taking a mail lasts, so two callers can meet inside the hand-over. */
    @Volatile var delayMs = 0L

    override fun send(mail: OutgoingMail): String {
        if (failing) throw MailUnavailableException()
        // test-quality: allow-sleep a slow mail server is the situation under test: concurrent senders must overlap inside the hand-over
        if (delayMs > 0) Thread.sleep(delayMs)
        sent += mail
        check(!failAfterAccept) { "failed after the server accepted the mail" }
        return mail.messageId
    }

    /** What went out with [messageId] (`<mail id@domain>`). */
    fun withId(mailId: String): List<OutgoingMail> = sent.filter { it.messageId.startsWith("<$mailId@") }
}

/** Names practice would give: [name] registers one for an id (a client group or an entity); others are not found. */
class FakeClientNames : ClientNames {
    private val names = ConcurrentHashMap<UUID, String>()

    fun name(
        id: String,
        value: String,
    ) {
        names[UUID.fromString(id)] = value
    }

    override fun names(
        clientId: UUID,
        entityId: UUID?,
        bearerToken: String?,
    ): Map<String, String> =
        listOfNotNull(
            names[clientId]?.let { "client" to it },
            entityId?.let { names[it] }?.let { "entity" to it },
        ).toMap()
}

/**
 * The owners of commented records in the tests: a record of another service (`work:job:{id}`) is readable when a test
 * said so ([readable], with its client group), else it is not (404); `conversation:` records go to the real check.
 */
class FakeRecordOwners(
    private val real: RecordReads,
) : RecordReads {
    private val records = ConcurrentHashMap<String, Optional<UUID>>()

    fun readable(
        ref: String,
        clientId: UUID? = null,
    ) {
        records[ref] = Optional.ofNullable(clientId)
    }

    override fun readable(
        caller: Caller,
        ref: RecordReference,
        bearerToken: String?,
    ): ReadableRecord? {
        if (ref.service == "conversation") return real.readable(caller, ref, bearerToken)
        return records[ref.text]?.let { ReadableRecord(it.orElse(null)) }
    }
}

/** Synthetic ids only: a random UUID, never a real identifier. */
fun someone(): String = UUID.randomUUID().toString()
