package bg.taxfiller.notification

import bg.taxfiller.messaging.Event
import bg.taxfiller.notification.client.ContactPoints
import bg.taxfiller.notification.event.NotifyRequestedListener
import bg.taxfiller.notification.model.Channel
import bg.taxfiller.notification.model.ChannelSetting
import bg.taxfiller.notification.model.NoticeRefusal
import bg.taxfiller.notification.model.PreferenceChange
import bg.taxfiller.notification.model.PreferenceRejectedException
import bg.taxfiller.notification.model.QuietHours
import bg.taxfiller.notification.service.DeliveryService
import bg.taxfiller.notification.service.DeviceTokenService
import bg.taxfiller.notification.service.PreferenceService
import com.fasterxml.jackson.databind.ObjectMapper
import io.kotest.assertions.throwables.shouldThrow
import io.kotest.matchers.collections.shouldBeEmpty
import io.kotest.matchers.collections.shouldContainExactlyInAnyOrder
import io.kotest.matchers.collections.shouldHaveSize
import io.kotest.matchers.shouldBe
import io.kotest.matchers.string.shouldContain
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
import java.time.Duration
import java.time.Instant
import java.time.LocalTime
import java.util.UUID

/**
 * AX11 routing: `notify.requested` in, deliveries out through fake providers. Unknown keys are refused and counted,
 * a channel switched off is not sent, quiet hours hold push back, failures retry and then fail, and no address, phone
 * number or token reaches a log line or an event.
 */
@SpringBootTest(properties = ["taxfiller.notification.nats.enabled=false"])
@Import(TestBeans::class, NoticeTestBeans::class)
class NoticeRoutingTest {
    companion object {
        @JvmStatic
        @DynamicPropertySource
        fun database(registry: DynamicPropertyRegistry) {
            registry.add("spring.datasource.url") { TestDatabase.url }
            registry.add("spring.flyway.default-schema") { TestDatabase.schema }
        }

        /** A made-up Expo token per account. */
        fun tokenOf(account: UUID): String = "ExponentPushToken[fakeDevice${account.toString().replace("-", "").take(16)}]"

        const val PHONE = "+359000000000"
    }

    @Autowired lateinit var listener: NotifyRequestedListener

    @Autowired lateinit var deliveries: DeliveryService

    @Autowired lateinit var preferences: PreferenceService

    @Autowired lateinit var devices: DeviceTokenService

    @Autowired lateinit var clock: MutableClock

    @Autowired lateinit var directory: FakeDirectory

    @Autowired lateinit var push: FakePushSender

    @Autowired lateinit var sms: FakeSmsSender

    @Autowired lateinit var viber: FakeViberSender

    @Autowired lateinit var email: CapturingEmailSender

    @Autowired lateinit var events: CapturingDeliveryEvents

    @Autowired lateinit var flags: FakeFlags

    @Autowired lateinit var metrics: FakeMetrics

    @Autowired lateinit var jdbc: JdbcClient

    @Autowired lateinit var json: ObjectMapper

    private val firm = UUID.randomUUID()

    @BeforeEach
    fun reset() {
        clock.now = Instant.parse("2026-12-09T10:00:00Z") // 12:00 in Sofia
        flags.on = true
        push.failuresLeft.set(0)
    }

    @AfterEach
    fun drain() {
        jdbc.sql("update notification_delivery set status = 'skipped' where status in ('scheduled', 'retrying', 'sending')").update()
    }

    /** A portal contact with a made-up address and number and one registered phone. */
    private fun contact(): UUID {
        val id = UUID.randomUUID()
        directory.points[id] = ContactPoints("contact-${id.toString().take(8)}@example.test", PHONE)
        devices.register(id, tokenOf(id), "ios")
        return id
    }

    private fun send(
        key: String,
        recipients: List<UUID>,
        eventId: UUID = UUID.randomUUID(),
        refs: Map<String, String> = mapOf("requestId" to UUID.randomUUID().toString(), "clientId" to UUID.randomUUID().toString()),
    ): UUID {
        val payload =
            mapOf(
                "schemaVersion" to 1,
                "eventId" to eventId.toString(),
                "occurredAt" to clock.now.toString(),
                "firmId" to firm.toString(),
                "actorId" to null,
                "eventKey" to key,
                "recipientIds" to recipients.map { it.toString() },
                "refs" to refs,
            )
        listener.onEvent(Event("notify.requested", json.writeValueAsBytes(payload), eventId.toString(), 1))
        return eventId
    }

    private fun statuses(eventId: UUID): Map<String, String> =
        jdbc
            .sql("select channel, status from notification_delivery where event_id = ?")
            .param(eventId)
            .query { rs, _ -> rs.getString("channel") to rs.getString("status") }
            .list()
            .toMap()

    @Test
    fun `a request reminder reaches a portal contact on its default channels`() {
        val contact = contact()
        val event = send("work.request.reminder", listOf(contact))
        statuses(event) shouldBe mapOf("in_app" to "sent", "push" to "sent", "email" to "sent")
        email.to(directory.points.getValue(contact).email!!) shouldHaveSize 1
        val mail = email.to(directory.points.getValue(contact).email!!).single()
        mail.subject shouldBe "Напомняне за поискани документи"
        mail.html shouldContain "http://localhost:8082/portal/requests/"
        push.sent.last().data["url"]!! shouldContain "taxfiller://portal/requests/"
    }

    private fun feeLetterRefs(): Map<String, String> =
        listOf("proposalId", "clientId", "letterId").associateWith { UUID.randomUUID().toString() }

    @Test
    fun `a fee letter notice reaches a portal contact on the channels of the sibling proposal notice`() {
        val contact = contact()
        val refs = feeLetterRefs()
        val sibling = send("practice.proposal.reminder", listOf(contact), refs = refs)
        val event = send("practice.proposal.fee_letter", listOf(contact), refs = refs)
        statuses(event) shouldBe statuses(sibling)
        statuses(event) shouldBe mapOf("in_app" to "sent", "push" to "sent", "email" to "sent")
        val mail = email.to(directory.points.getValue(contact).email!!).last()
        mail.html shouldContain "http://localhost:8082/portal/proposals/${refs.getValue("proposalId")}"
        push.sent.last().data["url"]!! shouldContain "taxfiller://portal/proposals/"
    }

    @Test
    fun `a fee letter notice follows the preferences and quiet hours of the contact`() {
        val contact = contact()
        preferences.update(
            contact,
            PreferenceChange(
                null,
                true,
                QuietHours(LocalTime.of(22, 0), LocalTime.of(7, 0)),
                listOf(ChannelSetting("practice.proposal.fee_letter", Channel.EMAIL, false)),
            ),
        )
        clock.now = Instant.parse("2026-12-09T21:30:00Z") // 23:30 in Sofia
        val refs = feeLetterRefs()
        val event = send("practice.proposal.fee_letter", listOf(contact), refs = refs)
        statuses(event) shouldBe mapOf("in_app" to "sent", "push" to "scheduled")
        email.to(directory.points.getValue(contact).email!!).shouldBeEmpty()
    }

    @Test
    fun `an unknown key is refused and counted and nothing is recorded or sent`() {
        val contact = contact()
        val before = metrics.refusedCount(NoticeRefusal.UNKNOWN_KEY)
        val pushes = push.sent.size
        val event = send("work.something_new", listOf(contact))
        statuses(event) shouldBe emptyMap()
        metrics.refusedCount(NoticeRefusal.UNKNOWN_KEY) shouldBe before + 1
        push.sent.size shouldBe pushes
    }

    @Test
    fun `the notice about a deletion goes out with the firm's flag off and whatever the person switched off (V48)`() {
        flags.on = false
        val partner = contact()
        val event = send("firm.deletion_requested", listOf(partner))
        statuses(event) shouldBe mapOf("in_app" to "sent", "email" to "sent")
        shouldThrow<PreferenceRejectedException> {
            preferences.update(
                partner,
                PreferenceChange(null, false, null, listOf(ChannelSetting("firm.deletion_requested", Channel.EMAIL, false))),
            )
        }.code shouldBe "setting_locked"
    }

    @Test
    fun `with the flag off a known key is counted and not sent`() {
        flags.on = false
        val before = metrics.refusedCount(NoticeRefusal.FLAG_OFF)
        statuses(send("conversation.mention", listOf(contact()), refs = mapOf("record" to "work:job:${UUID.randomUUID()}"))) shouldBe
            emptyMap()
        metrics.refusedCount(NoticeRefusal.FLAG_OFF) shouldBe before + 1
    }

    @Test
    fun `refs that are not ids are refused`() {
        statuses(send("work.request.reminder", listOf(contact()), refs = mapOf("requestId" to "<script>"))) shouldBe emptyMap()
    }

    @Test
    fun `a channel switched off is not sent, one switched on is`() {
        val contact = contact()
        preferences.update(
            contact,
            PreferenceChange(
                null,
                false,
                null,
                listOf(
                    ChannelSetting("work.request.reminder", Channel.EMAIL, false),
                    ChannelSetting("work.request.reminder", Channel.SMS, true),
                    ChannelSetting("work.request.reminder", Channel.VIBER, true),
                ),
            ),
        )
        val event = send("work.request.reminder", listOf(contact))
        // AF21: with SMS and Viber both on, one text: the Viber delivery, by SMS for a person who did not opt in to Viber
        statuses(event) shouldBe mapOf("in_app" to "sent", "push" to "sent", "viber" to "sent")
        email.to(directory.points.getValue(contact).email!!).shouldBeEmpty()
        sms.sent.last().phone shouldBe PHONE
        sms.sent.last().text shouldContain "/portal/requests/"
    }

    @Test
    fun `quiet hours hold push back until they end, e-mail and in-app go at once`() {
        val contact = contact()
        preferences.update(contact, PreferenceChange(null, true, QuietHours(LocalTime.of(22, 0), LocalTime.of(7, 0)), emptyList()))
        clock.now = Instant.parse("2026-12-09T21:30:00Z") // 23:30 in Sofia
        val pushes = push.sent.size
        val event = send("work.request.reminder", listOf(contact))
        statuses(event) shouldBe mapOf("in_app" to "sent", "email" to "sent", "push" to "scheduled")
        jdbc
            .sql("select due_at from notification_delivery where event_id = ? and channel = 'push'")
            .param(event)
            .query(Instant::class.java)
            .single() shouldBe Instant.parse("2026-12-10T05:00:00Z") // 07:00 in Sofia
        deliveries.runDue()
        push.sent.size shouldBe pushes
        clock.now = Instant.parse("2026-12-10T05:00:01Z")
        deliveries.runDue()
        statuses(event)["push"] shouldBe "sent"
        push.sent.size shouldBe pushes + 1
    }

    @Test
    fun `a redelivered command sends nothing twice`() {
        val contact = contact()
        val eventId = UUID.randomUUID()
        send("work.request.reminder", listOf(contact), eventId)
        send("work.request.reminder", listOf(contact), eventId)
        email.to(directory.points.getValue(contact).email!!) shouldHaveSize 1
        jdbc
            .sql("select count(*) from notification_delivery where event_id = ?")
            .param(eventId)
            .query(Int::class.java)
            .single() shouldBe 3
    }

    @Test
    fun `a failing push is retried with backoff, then goes to the dead letter (dead)`() {
        val contact = contact()
        push.failuresLeft.set(100)
        val event = send("work.request.reminder", listOf(contact))
        statuses(event)["push"] shouldBe "retrying"
        repeat(4) {
            clock.now = clock.now.plus(Duration.ofHours(2))
            deliveries.runDue()
        }
        statuses(event)["push"] shouldBe "dead"
        jdbc
            .sql("select attempts, failure from notification_delivery where event_id = ? and channel = 'push'")
            .param(event)
            .query { rs, _ -> rs.getInt(1) to rs.getString(2) }
            .single() shouldBe (5 to "IllegalStateException")
    }

    @Test
    fun `a device the provider reports gone is removed and the push is skipped`() {
        val contact = contact()
        val token = tokenOf(contact)
        push.gone += token
        val event = send("work.request.reminder", listOf(contact))
        statuses(event)["push"] shouldBe "skipped"
        devices.list(contact).shouldBeEmpty()
    }

    @Test
    fun `a contact without an address or device is skipped, not failed`() {
        val bare = UUID.randomUUID()
        val event = send("work.approval.requested", listOf(bare), refs = mapOf("approvalId" to UUID.randomUUID().toString()))
        statuses(event) shouldBe mapOf("in_app" to "sent", "push" to "skipped", "email" to "skipped")
    }

    @Test
    fun `bad recipient ids are counted and the good ones still notified`() {
        val before = metrics.refusedCount(NoticeRefusal.INVALID_RECIPIENT)
        val contact = contact()
        val payload =
            mapOf(
                "eventId" to UUID.randomUUID().toString(),
                "firmId" to firm.toString(),
                "eventKey" to "conversation.chat_message",
                "recipientIds" to listOf("not-an-id", contact.toString()),
                "refs" to mapOf("threadId" to UUID.randomUUID().toString()),
                "schemaVersion" to 2,
                "futureField" to "ignored",
            )
        listener.onEvent(Event("notify.requested", json.writeValueAsBytes(payload), "x", 1))
        metrics.refusedCount(NoticeRefusal.INVALID_RECIPIENT) shouldBe before + 1
        email.to(directory.points.getValue(contact).email!!) shouldHaveSize 1
    }

    @Test
    fun `no address, phone number or token appears in logs or events`() {
        val captured = LogCapture()
        val contact: UUID
        captured.use {
            contact = contact()
            preferences.update(
                contact,
                PreferenceChange(null, false, null, listOf(ChannelSetting("conversation.chat_message", Channel.SMS, true))),
            )
            push.failuresLeft.set(1)
            send("conversation.chat_message", listOf(contact), refs = mapOf("threadId" to UUID.randomUUID().toString()))
            clock.now = clock.now.plus(Duration.ofMinutes(5))
            deliveries.runDue()
            devices.remove(contact, devices.list(contact).single().id)
        }
        val address = directory.points.getValue(contact).email!!
        val token = tokenOf(contact)
        val logs = captured.text()
        logs shouldContain "delivery id="
        listOf(address, PHONE, token, "fakeDevice").forEach { logs shouldNotContain it }
        val outbox =
            jdbc
                .sql("select payload::text from outbox_event")
                .query(String::class.java)
                .list()
                .joinToString("\n")
        listOf(address, PHONE, token, "fakeDevice").forEach { outbox shouldNotContain it }
        events.events.map { it.second }.forEach { listOf(address, PHONE, token).forEach { secret -> it shouldNotContain secret } }
        val stored =
            jdbc
                .sql("select token_sealed || token_index from device_token")
                .query(String::class.java)
                .list()
                .joinToString()
        stored shouldNotContain "fakeDevice"
        sms.sent.map { it.text }.forEach { it shouldNotContain address }
        push.sent.last().tokens shouldContainExactlyInAnyOrder listOf(token)
    }
}
