package bg.taxfiller.notification

import bg.taxfiller.messaging.Event
import bg.taxfiller.notification.client.ContactPoints
import bg.taxfiller.notification.event.NotifyRequestedListener
import bg.taxfiller.notification.model.Channel
import bg.taxfiller.notification.model.ChannelKey
import bg.taxfiller.notification.model.ChannelSetting
import bg.taxfiller.notification.model.FirmDefaultChange
import bg.taxfiller.notification.model.Mute
import bg.taxfiller.notification.model.MuteKind
import bg.taxfiller.notification.model.PreferenceChange
import bg.taxfiller.notification.model.QuietHours
import bg.taxfiller.notification.service.ControlsService
import bg.taxfiller.notification.service.DeliveryService
import bg.taxfiller.notification.service.DeviceTokenService
import bg.taxfiller.notification.service.FirmDefaultsService
import bg.taxfiller.notification.service.InboxService
import bg.taxfiller.notification.service.PreferenceService
import com.fasterxml.jackson.databind.ObjectMapper
import io.kotest.matchers.collections.shouldBeEmpty
import io.kotest.matchers.collections.shouldHaveSize
import io.kotest.matchers.shouldBe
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
 * AF20: mutes, "urgent only" and the firm's defaults, end to end through `notify.requested` and the delivery timer with
 * fake providers. A muted client or thread sends no push, SMS, Viber or e-mail but the in-app notice is recorded;
 * urgent notices and mentions come through; "urgent only" hides the rest from the list; the precedence of the grid is
 * own choice, firm default, catalogue default; and nothing set in one firm reaches another.
 */
@SpringBootTest(properties = ["taxfiller.notification.nats.enabled=false"])
@Import(TestBeans::class, NoticeTestBeans::class)
class ControlsRoutingTest {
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

    @Autowired lateinit var preferences: PreferenceService

    @Autowired lateinit var controls: ControlsService

    @Autowired lateinit var firmDefaults: FirmDefaultsService

    @Autowired lateinit var inbox: InboxService

    @Autowired lateinit var devices: DeviceTokenService

    @Autowired lateinit var clock: MutableClock

    @Autowired lateinit var directory: FakeDirectory

    @Autowired lateinit var push: FakePushSender

    @Autowired lateinit var email: CapturingEmailSender

    @Autowired lateinit var flags: FakeFlags

    @Autowired lateinit var jdbc: JdbcClient

    @Autowired lateinit var json: ObjectMapper

    private val firm = UUID.randomUUID()
    private val otherFirm = UUID.randomUUID()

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

    /** A person with an address and a phone with the app on it. */
    private fun person(): UUID {
        val id = UUID.randomUUID()
        directory.points[id] = ContactPoints("person-${id.toString().take(8)}@example.test", null)
        devices.register(id, "ExponentPushToken[controls${id.toString().replace("-", "").take(16)}]", "ios")
        return id
    }

    private fun id() = UUID.randomUUID().toString()

    private fun send(
        key: String,
        recipient: UUID,
        refs: Map<String, String>,
        from: UUID = firm,
    ): UUID {
        val eventId = UUID.randomUUID()
        val payload =
            mapOf(
                "schemaVersion" to 1,
                "eventId" to eventId.toString(),
                "occurredAt" to clock.now.toString(),
                "firmId" to from.toString(),
                "eventKey" to key,
                "recipientIds" to listOf(recipient.toString()),
                "refs" to refs,
            )
        listener.onEvent(Event("notify.requested", json.writeValueAsBytes(payload), eventId.toString(), 1))
        return eventId
    }

    private fun job(
        client: String,
        recipient: UUID,
        from: UUID = firm,
    ) = send("work.job.assigned", recipient, mapOf("jobId" to id(), "clientId" to client), from)

    private fun statuses(eventId: UUID): Map<String, String> =
        jdbc
            .sql("select channel, status from notification_delivery where event_id = ?")
            .param(eventId)
            .query { rs, _ -> rs.getString("channel") to rs.getString("status") }
            .list()
            .toMap()

    private val everything = mapOf("in_app" to "sent", "push" to "sent", "email" to "sent")
    private val onlyInApp = mapOf("in_app" to "sent")

    @Test
    fun `a muted client sends no push or e-mail, the in-app notice is recorded and other clients still come`() {
        val me = person()
        val muted = UUID.randomUUID()
        controls.mute(me, firm, Mute(MuteKind.CLIENT, muted, null))
        statuses(job(muted.toString(), me)) shouldBe onlyInApp
        statuses(job(id(), me)) shouldBe everything
        email.to(directory.points.getValue(me).email!!) shouldHaveSize 1
    }

    @Test
    fun `a muted thread is silent and another thread of the same person is not`() {
        val me = person()
        val thread = UUID.randomUUID()
        controls.mute(me, firm, Mute(MuteKind.THREAD, thread, null))
        statuses(send("conversation.chat_message", me, mapOf("threadId" to thread.toString()))) shouldBe onlyInApp
        statuses(send("conversation.chat_message", me, mapOf("threadId" to id()))) shouldBe everything
    }

    @Test
    fun `an urgent notice and a mention come through a mute`() {
        val me = person()
        val client = UUID.randomUUID()
        controls.mute(me, firm, Mute(MuteKind.CLIENT, client, null))
        val refs = mapOf("invoiceId" to id(), "clientId" to client.toString())
        statuses(send("billing.invoice.overdue", me, refs)) shouldBe everything
        statuses(send("conversation.mention", me, mapOf("record" to "work:job:${id()}", "clientId" to client.toString()))) shouldBe
            mapOf("in_app" to "sent", "push" to "sent")
    }

    @Test
    fun `a mute with an end time ends by itself`() {
        val me = person()
        val client = UUID.randomUUID()
        controls.mute(me, firm, Mute(MuteKind.CLIENT, client, clock.now.plus(Duration.ofHours(2))))
        statuses(job(client.toString(), me)) shouldBe onlyInApp
        clock.now = clock.now.plus(Duration.ofHours(3))
        statuses(job(client.toString(), me)) shouldBe everything
        controls.view(me, firm).mutes.shouldBeEmpty()
    }

    @Test
    fun `a delivery waiting for quiet hours to end is dropped when the client was muted meanwhile`() {
        val me = person()
        val client = UUID.randomUUID()
        preferences.update(me, PreferenceChange(null, true, QuietHours(LocalTime.of(22, 0), LocalTime.of(7, 0)), emptyList()))
        clock.now = Instant.parse("2026-12-09T21:30:00Z") // 23:30 in Sofia
        val pushes = push.sent.size
        val event = job(client.toString(), me)
        statuses(event)["push"] shouldBe "scheduled"
        controls.mute(me, firm, Mute(MuteKind.CLIENT, client, null))
        clock.now = Instant.parse("2026-12-10T05:00:01Z")
        deliveries.runDue()
        statuses(event)["push"] shouldBe "skipped"
        jdbc
            .sql("select failure from notification_delivery where event_id = ? and channel = 'push'")
            .param(event)
            .query(String::class.java)
            .single() shouldBe "muted"
        push.sent.size shouldBe pushes
    }

    @Test
    fun `a mute in one firm does not reach the same person's notices from another firm`() {
        val me = person()
        val client = UUID.randomUUID()
        controls.mute(me, firm, Mute(MuteKind.CLIENT, client, null))
        statuses(job(client.toString(), me, from = otherFirm)) shouldBe everything
        controls.view(me, otherFirm).mutes.shouldBeEmpty()
        controls.unmute(me, otherFirm, MuteKind.CLIENT, client) shouldBe false
        statuses(job(client.toString(), me)) shouldBe onlyInApp
    }

    @Test
    fun `a mute of one person does not silence another`() {
        val me = person()
        val colleague = person()
        val client = UUID.randomUUID()
        controls.mute(me, firm, Mute(MuteKind.CLIENT, client, null))
        statuses(job(client.toString(), colleague)) shouldBe everything
    }

    @Test
    fun `urgent only stops push and e-mail of non-urgent notices, the in-app list still shows everything`() {
        val me = person()
        controls.setUrgentOnly(me, firm, true)
        val quiet = job(id(), me)
        statuses(quiet) shouldBe onlyInApp
        val urgent = send("billing.invoice.overdue", me, mapOf("invoiceId" to id(), "clientId" to id()))
        statuses(urgent) shouldBe everything
        inbox.list(me, 50).map { it.delivery.eventId }.toSet() shouldBe setOf(urgent, quiet)
        controls.setUrgentOnly(me, firm, false)
        statuses(job(id(), me)) shouldBe everything
        inbox.list(me, 50) shouldHaveSize 3
    }

    @Test
    fun `urgent only of one firm leaves the other firm's push and e-mail alone, and both lists show everything`() {
        val me = person()
        controls.setUrgentOnly(me, firm, true)
        val here = job(id(), me)
        val there = job(id(), me, from = otherFirm)
        statuses(there) shouldBe everything
        statuses(here) shouldBe onlyInApp
        inbox.list(me, 50).map { it.delivery.eventId }.toSet() shouldBe setOf(here, there)
    }

    @Test
    fun `the firm default is used until the person chooses, and a change of the default leaves their choice alone`() {
        val chooser = person()
        val follower = person()
        preferences.update(chooser, PreferenceChange(null, false, null, listOf(ChannelSetting("work.job.assigned", Channel.PUSH, true))))
        firmDefaults.update(firm, listOf(FirmDefaultChange(ChannelKey("work.job.assigned", Channel.PUSH), false)))
        statuses(job(id(), follower)) shouldBe mapOf("in_app" to "sent", "email" to "sent")
        statuses(job(id(), chooser)) shouldBe everything
        // the firm changes its mind: the follower follows, the chooser's own row is untouched
        firmDefaults.update(firm, listOf(FirmDefaultChange(ChannelKey("work.job.assigned", Channel.PUSH), true)))
        statuses(job(id(), follower)) shouldBe everything
        preferences.view(chooser).preferences.settings shouldBe listOf(ChannelSetting("work.job.assigned", Channel.PUSH, true))
        firmDefaults.update(firm, listOf(FirmDefaultChange(ChannelKey("work.job.assigned", Channel.PUSH), false)))
        preferences.view(chooser).preferences.settings shouldBe listOf(ChannelSetting("work.job.assigned", Channel.PUSH, true))
    }

    @Test
    fun `an own choice switching a channel off beats a firm default that switches it on`() {
        val me = person()
        firmDefaults.update(firm, listOf(FirmDefaultChange(ChannelKey("work.job.assigned", Channel.EMAIL), true)))
        preferences.update(me, PreferenceChange(null, false, null, listOf(ChannelSetting("work.job.assigned", Channel.EMAIL, false))))
        statuses(job(id(), me)) shouldBe mapOf("in_app" to "sent", "push" to "sent")
    }

    @Test
    fun `a reset removes the own choice so the firm default applies again`() {
        val me = person()
        firmDefaults.update(firm, listOf(FirmDefaultChange(ChannelKey("work.job.assigned", Channel.PUSH), false)))
        preferences.update(me, PreferenceChange(null, false, null, listOf(ChannelSetting("work.job.assigned", Channel.PUSH, true))))
        statuses(job(id(), me)) shouldBe everything
        preferences.update(me, PreferenceChange(null, false, null, emptyList(), listOf(ChannelKey("work.job.assigned", Channel.PUSH))))
        statuses(job(id(), me)) shouldBe mapOf("in_app" to "sent", "email" to "sent")
    }

    @Test
    fun `the defaults of one firm do not apply to notices from another firm`() {
        val me = person()
        firmDefaults.update(firm, listOf(FirmDefaultChange(ChannelKey("work.job.assigned", Channel.PUSH), false)))
        statuses(job(id(), me, from = otherFirm)) shouldBe everything
        statuses(job(id(), me)) shouldBe mapOf("in_app" to "sent", "email" to "sent")
        firmDefaults.view(otherFirm).defaults.shouldBeEmpty()
    }
}
