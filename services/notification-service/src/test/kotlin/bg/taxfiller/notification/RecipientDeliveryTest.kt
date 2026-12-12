package bg.taxfiller.notification

import bg.taxfiller.messaging.Event
import bg.taxfiller.notification.event.NotifyRequestedListener
import bg.taxfiller.notification.model.DigestChange
import bg.taxfiller.notification.model.PreferenceChange
import bg.taxfiller.notification.service.DeliveryService
import bg.taxfiller.notification.service.DigestService
import bg.taxfiller.notification.service.PreferenceService
import com.fasterxml.jackson.databind.ObjectMapper
import io.kotest.matchers.collections.shouldBeEmpty
import io.kotest.matchers.collections.shouldHaveSize
import io.kotest.matchers.shouldBe
import io.kotest.matchers.string.shouldNotContain
import org.junit.jupiter.api.AfterEach
import org.junit.jupiter.api.BeforeEach
import org.junit.jupiter.api.Test
import org.springframework.beans.factory.annotation.Autowired
import org.springframework.boot.test.context.SpringBootTest
import org.springframework.context.annotation.Import
import org.springframework.jdbc.core.simple.JdbcClient
import org.springframework.test.context.DynamicPropertyRegistry
import org.springframework.test.context.DynamicPropertySource
import java.sql.Date
import java.time.Instant
import java.util.UUID

/**
 * A firm notice and the digest with the real address lookup over a fake identity-service: the mail arrives, an account
 * without an address is skipped, and while identity is away the mail waits for a retry instead of ending as `no_address`.
 */
@SpringBootTest(properties = ["taxfiller.notification.nats.enabled=false"])
@Import(TestBeans::class, NoticeTestBeans::class)
class RecipientDeliveryTest {
    companion object {
        @JvmStatic
        @DynamicPropertySource
        fun database(registry: DynamicPropertyRegistry) {
            registry.add("spring.datasource.url") { TestDatabase.url }
            registry.add("spring.flyway.default-schema") { TestDatabase.schema }
        }
    }

    @Autowired lateinit var listener: NotifyRequestedListener

    @Autowired lateinit var deliveries: DeliveryService

    @Autowired lateinit var digest: DigestService

    @Autowired lateinit var preferences: PreferenceService

    @Autowired lateinit var clock: MutableClock

    @Autowired lateinit var directory: FakeDirectory

    @Autowired lateinit var email: CapturingEmailSender

    @Autowired lateinit var flags: FakeFlags

    @Autowired lateinit var jdbc: JdbcClient

    @Autowired lateinit var json: ObjectMapper

    private lateinit var identity: FakeIdentity

    @BeforeEach
    fun start() {
        clock.now = Instant.parse("2026-12-09T10:00:00Z") // 12:00 in Sofia
        flags.on = true
        email.failuresLeft.set(0)
        identity = FakeIdentity()
        directory.real = identity.directory(clock)
        clear()
    }

    @AfterEach
    fun stop() {
        directory.real = null
        identity.close()
        clear()
    }

    private fun clear() {
        jdbc.sql("delete from notification_digest").update()
        jdbc
            .sql("update notification_delivery set status = 'skipped' where status in ('held', 'scheduled', 'retrying', 'sending')")
            .update()
    }

    private fun account(address: Boolean = true): UUID {
        val id = UUID.randomUUID()
        if (address) identity.emails[id] = "notice-${id.toString().take(8)}@example.test"
        return id
    }

    private fun mailsTo(account: UUID) = email.to(identity.emails.getValue(account))

    private fun send(recipient: UUID) {
        val eventId = UUID.randomUUID()
        val payload =
            mapOf(
                "eventId" to eventId.toString(),
                "firmId" to UUID.randomUUID().toString(),
                "eventKey" to "work.job.assigned",
                "recipientIds" to listOf(recipient.toString()),
                "refs" to mapOf("jobId" to UUID.randomUUID().toString()),
            )
        listener.onEvent(Event("notify.requested", json.writeValueAsBytes(payload), eventId.toString(), 1))
    }

    /** Status and code of the account's e-mail delivery. */
    private fun mailRow(account: UUID): Pair<String, String?> =
        jdbc
            .sql("select status, failure from notification_delivery where account_id = ? and channel = 'email'")
            .param(account)
            .query { rs, _ -> rs.getString(1) to rs.getString(2) }
            .single()

    private fun lastDay(account: UUID): Date? =
        jdbc
            .sql("select last_day from notification_digest where account_id = ?")
            .param(account)
            .query { rs, _ -> listOf(rs.getDate(1)) }
            .single()
            .first()

    @Test
    fun `a notice reaches the address identity-service gives`() {
        val me = account()
        send(me)
        mailsTo(me) shouldHaveSize 1
        mailRow(me) shouldBe ("sent" to null)
    }

    @Test
    fun `an account without an address is skipped at once`() {
        val me = account(address = false)
        send(me)
        mailRow(me) shouldBe ("skipped" to "no_address")
    }

    @Test
    fun `while identity is away the mail is retried, then delivered`() {
        val me = account()
        LogCapture().use { log ->
            identity.lookupStatus = 503
            send(me)
            mailRow(me) shouldBe ("retrying" to "RecipientDirectoryUnavailableException")
            identity.lookupStatus = 200
            deliveries.runDue() // not due yet
            mailRow(me).first shouldBe "retrying"
            clock.now = clock.now.plusSeconds(30)
            deliveries.runDue()
            log.text() shouldNotContain identity.emails.getValue(me)
        }
        mailRow(me) shouldBe ("sent" to null)
        mailsTo(me) shouldHaveSize 1
    }

    @Test
    fun `the digest gives its day back while identity is away and goes out afterwards`() {
        val me = account()
        preferences.update(me, PreferenceChange(null, false, null, emptyList(), digest = DigestChange(true, 8)))
        send(me)
        mailRow(me).first shouldBe "held"
        clock.now = Instant.parse("2026-12-10T06:00:00Z") // 08:00 in Sofia
        identity.lookupStatus = 503
        digest.runDue() shouldBe 0
        mailRow(me) shouldBe ("held" to null)
        lastDay(me) shouldBe null
        mailsTo(me).shouldBeEmpty()

        identity.lookupStatus = 200
        clock.now = clock.now.plusSeconds(60)
        digest.runDue() shouldBe 1
        mailRow(me).first shouldBe "sent"
        mailsTo(me) shouldHaveSize 1
    }
}
