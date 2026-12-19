package bg.taxfiller.notification

import bg.taxfiller.messaging.Event
import bg.taxfiller.notification.client.ContactPoints
import bg.taxfiller.notification.client.ProviderFailureException
import bg.taxfiller.notification.event.NotifyRequestedListener
import bg.taxfiller.notification.model.Channel
import bg.taxfiller.notification.model.ChannelSetting
import bg.taxfiller.notification.model.FeatureFlags
import bg.taxfiller.notification.model.PreferenceChange
import bg.taxfiller.notification.repository.TextPreferenceRepository
import bg.taxfiller.notification.service.DeliveryService
import bg.taxfiller.notification.service.PreferenceService
import com.fasterxml.jackson.databind.ObjectMapper
import io.kotest.matchers.collections.shouldBeEmpty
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
import java.time.Duration
import java.time.Instant
import java.util.UUID

/**
 * AF22 on the real database: SMS and Viber behind their flags, retries with backoff ending in the dead letter, a
 * permanent refusal ending `failed` at once, one delivery per (event, account, channel), and the newest status per
 * channel in the preferences. Phone numbers never reach a log line or the preferences. AF21 changed the planning: with
 * both text cells on only the Viber delivery is made (it falls back to SMS, TextFallbackTest), so each test here opens
 * the one channel it is about.
 */
@SpringBootTest(properties = ["taxfiller.notification.nats.enabled=false"])
@Import(TestBeans::class, NoticeTestBeans::class)
class TextChannelsTest {
    companion object {
        @JvmStatic
        @DynamicPropertySource
        fun database(registry: DynamicPropertyRegistry) {
            registry.add("spring.datasource.url") { TestDatabase.url }
            registry.add("spring.flyway.default-schema") { TestDatabase.schema }
        }

        const val PHONE = "+359000000042"
        const val KEY = "work.request.reminder"
    }

    @Autowired lateinit var listener: NotifyRequestedListener

    @Autowired lateinit var deliveries: DeliveryService

    @Autowired lateinit var preferences: PreferenceService

    @Autowired lateinit var clock: MutableClock

    @Autowired lateinit var directory: FakeDirectory

    @Autowired lateinit var sms: FakeSmsSender

    @Autowired lateinit var viber: FakeViberSender

    @Autowired lateinit var flags: FakeFlags

    @Autowired lateinit var jdbc: JdbcClient

    @Autowired lateinit var json: ObjectMapper

    @Autowired lateinit var textPreferences: TextPreferenceRepository

    private val firm = UUID.randomUUID()

    @BeforeEach
    fun reset() {
        clock.now = Instant.parse("2026-12-09T10:00:00Z")
        flags.on = true
        flags.off.clear()
        sms.failuresLeft.set(0)
        viber.failuresLeft.set(0)
        viber.failure = ProviderFailureException("http_503", true)
        sms.sent.clear()
        viber.sent.clear()
    }

    @AfterEach
    fun drain() {
        flags.off.clear()
        jdbc.sql("update notification_delivery set status = 'skipped' where status in ('scheduled', 'retrying', 'sending')").update()
    }

    /** A contact with [text] the only text channel switched on for the reminder (opted in to Viber); [phone] is its number. */
    private fun contact(
        phone: String? = PHONE,
        text: Channel = Channel.SMS,
    ): UUID {
        val id = UUID.randomUUID()
        directory.points[id] = ContactPoints(null, phone)
        textPreferences.setViberOptIn(id, true, clock.now)
        preferences.update(
            id,
            PreferenceChange(
                null,
                false,
                null,
                listOf(
                    ChannelSetting(KEY, Channel.SMS, text == Channel.SMS),
                    ChannelSetting(KEY, Channel.VIBER, text == Channel.VIBER),
                    ChannelSetting(KEY, Channel.EMAIL, false),
                    ChannelSetting(KEY, Channel.PUSH, false),
                ),
            ),
        )
        return id
    }

    private fun send(
        recipient: UUID,
        eventId: UUID = UUID.randomUUID(),
    ): UUID {
        val payload =
            mapOf(
                "schemaVersion" to 1,
                "eventId" to eventId.toString(),
                "occurredAt" to clock.now.toString(),
                "firmId" to firm.toString(),
                "actorId" to null,
                "eventKey" to KEY,
                "recipientIds" to listOf(recipient.toString()),
                "refs" to mapOf("requestId" to UUID.randomUUID().toString(), "clientId" to UUID.randomUUID().toString()),
            )
        listener.onEvent(Event("notify.requested", json.writeValueAsBytes(payload), eventId.toString(), 1))
        return eventId
    }

    private fun row(
        event: UUID,
        channel: String,
    ): Triple<String, Int, String?> =
        jdbc
            .sql("select status, attempts, failure from notification_delivery where event_id = ? and channel = ?")
            .params(event, channel)
            .query { rs, _ -> Triple(rs.getString(1), rs.getInt(2), rs.getString(3)) }
            .single()

    private fun passTime(times: Int) =
        repeat(times) {
            clock.now = clock.now.plus(Duration.ofHours(2))
            deliveries.runDue()
        }

    @Test
    fun `SMS and Viber are skipped while their flags are off and sent when on`() {
        flags.off += listOf(FeatureFlags.SMS, FeatureFlags.VIBER)
        val off = send(contact())
        row(off, "sms").first shouldBe "skipped"
        row(off, "sms").third shouldBe "sms_off"
        row(send(contact(text = Channel.VIBER)), "viber").third shouldBe "viber_off"
        sms.sent.shouldBeEmpty()
        flags.off.clear()
        row(send(contact()), "sms").first shouldBe "sent"
        row(send(contact(text = Channel.VIBER)), "viber").first shouldBe "sent"
        sms.sent.single().phone shouldBe PHONE
        viber.sent.single().phone shouldBe PHONE
    }

    @Test
    fun `no number and a malformed number are skipped, never sent`() {
        row(send(contact(null)), "sms").third shouldBe "no_phone"
        row(send(contact("0888 123 456", Channel.VIBER)), "viber").third shouldBe "invalid_phone"
        sms.sent.shouldBeEmpty()
        viber.sent.shouldBeEmpty()
    }

    @Test
    fun `a retryable failure is retried with backoff and ends dead after the last attempt`() {
        sms.failuresLeft.set(100)
        val event = send(contact())
        row(event, "sms") shouldBe Triple("retrying", 1, "http_503")
        passTime(4)
        row(event, "sms") shouldBe Triple("dead", 5, "http_503")
        passTime(1)
        row(event, "sms").first shouldBe "dead"
    }

    @Test
    fun `a retry that succeeds ends sent`() {
        sms.failuresLeft.set(2)
        val event = send(contact())
        passTime(2)
        row(event, "sms").first shouldBe "sent"
        sms.sent.size shouldBe 1
    }

    @Test
    fun `a permanent refusal ends failed at once and is not retried`() {
        viber.failuresLeft.set(100)
        viber.failure = ProviderFailureException("http_400", false)
        // with SMS off there is no fallback: the permanent refusal stands
        flags.off += FeatureFlags.SMS
        val event = send(contact(text = Channel.VIBER))
        row(event, "viber") shouldBe Triple("failed", 1, "http_400")
        passTime(2)
        row(event, "viber").second shouldBe 1
    }

    @Test
    fun `a redelivered event sends one SMS`() {
        val contact = contact()
        val event = send(contact)
        send(contact, event)
        sms.sent.size shouldBe 1
        jdbc
            .sql(
                "select count(*) from notification_delivery where event_id = ? and channel = 'sms'",
            ).param(event)
            .query(Int::class.java)
            .single() shouldBe
            1
    }

    @Test
    fun `the preferences show how the newest delivery on each channel ended, with codes only`() {
        sms.failuresLeft.set(100)
        val contact = contact()
        send(contact)
        passTime(4)
        val view = preferences.view(contact)
        val byChannel = view.lastDeliveries.associateBy { it.channel }
        byChannel.getValue(Channel.SMS).status.code shouldBe "dead"
        byChannel.getValue(Channel.SMS).failure shouldBe "http_503"
        view.lastDeliveries.toString() shouldNotContain PHONE
    }

    @Test
    fun `an account that never got anything has no delivery status`() {
        preferences.view(UUID.randomUUID()).lastDeliveries.shouldBeEmpty()
    }
}
