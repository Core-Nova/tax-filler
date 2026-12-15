package bg.taxfiller.notification

import bg.taxfiller.messaging.EmailRecipient
import bg.taxfiller.messaging.EmailRequested
import bg.taxfiller.messaging.Event
import bg.taxfiller.notification.client.ContactPoints
import bg.taxfiller.notification.entity.MessageLogEntity
import bg.taxfiller.notification.event.EmailRequestedListener
import bg.taxfiller.notification.event.NotifyRequestedListener
import bg.taxfiller.notification.mapper.EmailRequestMapper
import bg.taxfiller.notification.model.EmailDeliveryException
import bg.taxfiller.notification.model.MessageBusyException
import bg.taxfiller.notification.repository.MessageLogRepository
import bg.taxfiller.notification.service.DeliveryService
import bg.taxfiller.notification.service.EmailDispatchService
import bg.taxfiller.notification.service.NoticeRequestService
import com.fasterxml.jackson.databind.ObjectMapper
import io.kotest.assertions.throwables.shouldThrow
import io.kotest.matchers.collections.shouldHaveSize
import io.kotest.matchers.shouldBe
import org.junit.jupiter.api.BeforeEach
import org.junit.jupiter.api.Test
import org.springframework.beans.factory.annotation.Autowired
import org.springframework.boot.test.context.SpringBootTest
import org.springframework.context.annotation.Import
import org.springframework.jdbc.core.simple.JdbcClient
import org.springframework.test.context.DynamicPropertyRegistry
import org.springframework.test.context.DynamicPropertySource
import java.sql.Timestamp
import java.time.Duration
import java.time.Instant
import java.util.UUID
import java.util.concurrent.CountDownLatch
import java.util.concurrent.Executors
import java.util.concurrent.atomic.AtomicInteger

/**
 * O08: the same command delivered twice makes one notification and one e-mail, a failed send retries with backoff and
 * stops at the limit, and what a crash can and cannot repeat.
 *
 * Both paths are at-least-once with an idempotency key (`messageId` in `message_log`; command, account and channel in
 * `notification_delivery`). A crash AFTER the provider accepted a message and BEFORE the result is written cannot be told
 * from a crash before the send: the next delivery (after the lease, 60 s for e-mail, 10 minutes for notices) sends again.
 * That one duplicate is accepted and documented in the service README; every other repeat is prevented here.
 */
@SpringBootTest(properties = ["taxfiller.notification.nats.enabled=false"])
@Import(TestBeans::class, NoticeTestBeans::class)
class IdempotentDeliveryTest {
    companion object {
        @JvmStatic
        @DynamicPropertySource
        fun database(registry: DynamicPropertyRegistry) {
            registry.add("spring.datasource.url") { TestDatabase.url }
            registry.add("spring.flyway.default-schema") { TestDatabase.schema }
        }
    }

    @Autowired lateinit var emailListener: EmailRequestedListener

    @Autowired lateinit var dispatch: EmailDispatchService

    @Autowired lateinit var messageLog: MessageLogRepository

    @Autowired lateinit var requests: NoticeRequestService

    @Autowired lateinit var deliveries: DeliveryService

    @Autowired lateinit var clock: MutableClock

    @Autowired lateinit var directory: FakeDirectory

    @Autowired lateinit var sender: CapturingEmailSender

    @Autowired lateinit var events: CapturingDeliveryEvents

    @Autowired lateinit var jdbc: JdbcClient

    @Autowired lateinit var json: ObjectMapper

    private val firm = UUID.randomUUID()

    @BeforeEach
    fun reset() {
        clock.now = Instant.parse("2026-12-09T10:00:00Z")
        sender.failuresLeft.set(0)
    }

    private fun command(
        id: String = "msg-" + UUID.randomUUID(),
        address: String = "idem-${UUID.randomUUID()}@example.test",
    ) = EmailRequested(
        id,
        "verify_email",
        "bg",
        EmailRecipient(UUID.randomUUID(), address),
        mapOf("link" to "https://app.taxfiller.localhost/verify-email?token=abc"),
        "user.registered",
    )

    private fun event(
        command: EmailRequested,
        deliveries: Long = 1,
    ) = Event("notify.email.requested", json.writeValueAsBytes(command), command.messageId, deliveries)

    private fun rows(id: String) =
        jdbc
            .sql("select count(*) from message_log where message_id = ?")
            .param(id)
            .query(Int::class.java)
            .single()

    // ---- notify.email.requested -------------------------------------------------------------------------------

    @Test
    fun `an e-mail command delivered twice, after a consumer restart and as a duplicate publish sends one e-mail`() {
        val cmd = command()
        emailListener.onEvent(event(cmd))
        emailListener.onEvent(event(cmd, deliveries = 2)) // the queue redelivers
        val restarted = EmailRequestedListener(json, EmailRequestMapper(), dispatch) // a new process, no memory
        restarted.onEvent(event(cmd, deliveries = 3))
        emailListener.onEvent(event(cmd.copy(params = cmd.params))) // the publisher sent it again with the same id
        sender.to(cmd.recipient.email) shouldHaveSize 1
        rows(cmd.messageId) shouldBe 1
        messageLog.find(cmd.messageId)!!.status shouldBe "sent"
    }

    @Test
    fun `replicas handling the same message at the same moment send it once`() {
        val cmd = command()
        val sentBefore = sender.sent.size
        val replicas = 6
        val start = CountDownLatch(1)
        val busy = AtomicInteger()
        val pool = Executors.newFixedThreadPool(replicas)
        try {
            List(replicas) {
                pool.submit {
                    start.await()
                    try {
                        emailListener.onEvent(event(cmd))
                    } catch (_: MessageBusyException) {
                        busy.incrementAndGet() // the queue would deliver it again later; the first one has sent it
                    }
                }
            }.also { start.countDown() }.forEach { it.get() }
        } finally {
            pool.shutdown()
        }
        sender.to(cmd.recipient.email) shouldHaveSize 1
        (sender.sent.size - sentBefore) shouldBe 1
        messageLog.find(cmd.messageId)!!.status shouldBe "sent"
    }

    @Test
    fun `a delivery that finds the lease of another is asked to come back and takes over when the lease has run out`() {
        val cmd = command()
        // another replica holds the message: it is sending it, or it died while sending
        messageLog.insertIfAbsent(
            MessageLogEntity(
                cmd.messageId,
                "verify_email",
                "bg",
                cmd.recipient.userId,
                "pending",
                "user.registered",
                null,
                null,
                0,
                clock.now,
                clock.now,
            ),
        )
        messageLog.claim(cmd.messageId, clock.now, clock.now.plus(Duration.ofSeconds(60))) shouldBe true
        shouldThrow<MessageBusyException> { emailListener.onEvent(event(cmd, deliveries = 2)) }
        sender.to(cmd.recipient.email) shouldHaveSize 0
        clock.now = clock.now.plus(Duration.ofSeconds(61))
        emailListener.onEvent(event(cmd, deliveries = 3))
        sender.to(cmd.recipient.email) shouldHaveSize 1
        messageLog.find(cmd.messageId)!!.status shouldBe "sent"
        emailListener.onEvent(event(cmd, deliveries = 4))
        sender.to(cmd.recipient.email) shouldHaveSize 1
    }

    @Test
    fun `a failed send is redelivered up to the limit, then the message is dead and a late redelivery sends nothing`() {
        val cmd = command()
        val failedBefore = events.events.count { it.first == "notify.email.failed" }
        sender.failuresLeft.set(1000)
        repeat(5) { shouldThrow<EmailDeliveryException> { emailListener.onEvent(event(cmd, deliveries = it + 1L)) } }
        messageLog.find(cmd.messageId)!!.let {
            it.status shouldBe "failed"
            it.attempts shouldBe 5
        }
        emailListener.onGiveUp(event(cmd, deliveries = 5), EmailDeliveryException())
        messageLog.find(cmd.messageId)!!.status shouldBe "dead"
        events.events.count { it.first == "notify.email.failed" } - failedBefore shouldBe 1
        sender.failuresLeft.set(0)
        emailListener.onEvent(event(cmd, deliveries = 6))
        sender.to(cmd.recipient.email) shouldHaveSize 0
        emailListener.onGiveUp(event(cmd, deliveries = 6), EmailDeliveryException()) // nothing more is reported
        events.events.count { it.first == "notify.email.failed" } - failedBefore shouldBe 1
    }

    @Test
    fun `giving up never turns a sent message dead`() {
        val cmd = command()
        emailListener.onEvent(event(cmd))
        emailListener.onGiveUp(event(cmd, deliveries = 5), MessageBusyException())
        messageLog.find(cmd.messageId)!!.status shouldBe "sent"
    }

    // ---- notification_delivery (notify.requested) --------------------------------------------------------------

    private fun contactWithAddress(): UUID {
        val id = UUID.randomUUID()
        directory.points[id] = ContactPoints("contact-${id.toString().take(8)}@example.test", null)
        return id
    }

    private fun notice(
        recipient: UUID,
        eventId: UUID,
        listener: NotifyRequestedListener,
        deliveries: Long = 1,
    ) {
        val payload =
            mapOf(
                "schemaVersion" to 1,
                "eventId" to eventId.toString(),
                "occurredAt" to clock.now.toString(),
                "firmId" to firm.toString(),
                "actorId" to null,
                "eventKey" to "work.request.reminder",
                "recipientIds" to listOf(recipient.toString()),
                "refs" to mapOf("requestId" to UUID.randomUUID().toString(), "clientId" to UUID.randomUUID().toString()),
            )
        listener.onEvent(Event("notify.requested", json.writeValueAsBytes(payload), eventId.toString(), deliveries))
    }

    private fun count(
        eventId: UUID,
        channel: String,
    ) = jdbc
        .sql("select count(*) from notification_delivery where event_id = ? and channel = ?")
        .params(eventId, channel)
        .query(Int::class.java)
        .single()

    private fun emailRow(eventId: UUID) =
        jdbc
            .sql("select status, attempts, due_at from notification_delivery where event_id = ? and channel = 'email'")
            .param(eventId)
            .query { rs, _ -> Triple(rs.getString(1), rs.getInt(2), rs.getTimestamp(3)?.toInstant()) }
            .single()

    @Test
    fun `a notice delivered twice, after a restart and as a duplicate makes one inbox entry and one e-mail`() {
        val contact = contactWithAddress()
        val eventId = UUID.randomUUID()
        val listener = NotifyRequestedListener(json, requests, deliveries)
        notice(contact, eventId, listener)
        notice(contact, eventId, listener, deliveries = 2)
        notice(contact, eventId, NotifyRequestedListener(json, requests, deliveries), deliveries = 3) // restarted consumer
        sender.to(directory.points.getValue(contact).email!!) shouldHaveSize 1
        count(eventId, "in_app") shouldBe 1
        count(eventId, "email") shouldBe 1
    }

    @Test
    fun `a failing e-mail retries after 30 s, 1, 2 and 4 minutes and then stops with one failed record`() {
        val contact = contactWithAddress()
        val eventId = UUID.randomUUID()
        sender.failuresLeft.set(1000)
        notice(contact, eventId, NotifyRequestedListener(json, requests, deliveries))
        val waits = mutableListOf<Long>()
        while (emailRow(eventId).first == "retrying") {
            val (_, _, due) = emailRow(eventId)
            waits.add(Duration.between(clock.now, due).seconds)
            clock.now = due!!
            deliveries.runDue()
        }
        waits shouldBe listOf(30L, 60L, 120L, 240L)
        emailRow(eventId).let {
            it.first shouldBe "failed"
            it.second shouldBe 5
        }
        sender.failuresLeft.set(0)
        clock.now = clock.now.plus(Duration.ofDays(1))
        deliveries.runDue()
        sender.to(directory.points.getValue(contact).email!!) shouldHaveSize 0 // the limit is final
        emailRow(eventId).first shouldBe "failed"
    }

    @Test
    fun `a crash while sending a notice is picked up after ten minutes, which can send it a second time`() {
        val contact = contactWithAddress()
        val eventId = UUID.randomUUID()
        val address = directory.points.getValue(contact).email!!
        notice(contact, eventId, NotifyRequestedListener(json, requests, deliveries))
        sender.to(address) shouldHaveSize 1
        // the process died after the provider took the message and before 'sent' was written: the row is left 'sending'
        jdbc
            .sql("update notification_delivery set status = 'sending', updated_at = ? where event_id = ? and channel = 'email'")
            .params(Timestamp.from(clock.now), eventId)
            .update()
        clock.now = clock.now.plus(Duration.ofMinutes(9))
        deliveries.runDue()
        sender.to(address) shouldHaveSize 1 // not before the lease has run out
        clock.now = clock.now.plus(Duration.ofMinutes(2))
        deliveries.runDue()
        // accepted duplicate: a crash between send and write cannot be told from a crash before the send
        sender.to(address) shouldHaveSize 2
        emailRow(eventId).first shouldBe "sent"
        deliveries.runDue()
        sender.to(address) shouldHaveSize 2
    }
}
