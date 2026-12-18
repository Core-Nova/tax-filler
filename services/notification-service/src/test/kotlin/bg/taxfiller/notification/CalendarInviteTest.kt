package bg.taxfiller.notification

import bg.taxfiller.messaging.CalendarInviteRequested
import bg.taxfiller.messaging.Event
import bg.taxfiller.messaging.InviteAttendee
import bg.taxfiller.notification.client.ContactPoints
import bg.taxfiller.notification.client.RecipientDirectory
import bg.taxfiller.notification.client.RecipientDirectoryUnavailableException
import bg.taxfiller.notification.entity.PreferenceEntity
import bg.taxfiller.notification.event.CalendarInviteListener
import bg.taxfiller.notification.model.FeatureFlags
import bg.taxfiller.notification.repository.MessageLogRepository
import bg.taxfiller.notification.repository.PreferenceRepository
import bg.taxfiller.notification.service.CalendarInviteOutcome
import bg.taxfiller.notification.service.CalendarInviteService
import com.fasterxml.jackson.databind.ObjectMapper
import io.kotest.assertions.throwables.shouldThrow
import io.kotest.matchers.collections.shouldBeEmpty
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
import org.springframework.test.context.DynamicPropertyRegistry
import org.springframework.test.context.DynamicPropertySource
import java.time.Instant
import java.util.UUID

/**
 * AF16: the meeting invitation e-mail from work-service's `notify.calendar_invite.requested`: the address comes from the
 * directory at send time, the `.ics` is attached, a redelivered command is one mail, nothing without the flag or an address.
 */
@SpringBootTest(properties = ["taxfiller.notification.nats.enabled=false"])
@Import(TestBeans::class, NoticeTestBeans::class)
class CalendarInviteTest {
    companion object {
        @JvmStatic
        @DynamicPropertySource
        fun database(registry: DynamicPropertyRegistry) {
            registry.add("spring.datasource.url") { TestDatabase.url }
            registry.add("spring.flyway.default-schema") { TestDatabase.schema }
        }
    }

    @Autowired lateinit var listener: CalendarInviteListener

    @Autowired lateinit var service: CalendarInviteService

    @Autowired lateinit var directory: FakeDirectory

    @Autowired lateinit var email: CapturingEmailSender

    @Autowired lateinit var flags: FakeFlags

    @Autowired lateinit var messageLog: MessageLogRepository

    @Autowired lateinit var preferences: PreferenceRepository

    @Autowired lateinit var json: ObjectMapper

    @BeforeEach
    fun reset() {
        flags.on = true
        flags.off.clear()
        directory.real = null
    }

    @AfterEach
    fun restore() {
        directory.real = null
    }

    private fun person(): UUID {
        val id = UUID.randomUUID()
        directory.points[id] = ContactPoints("p-${id.toString().take(8)}@example.test", null)
        return id
    }

    private fun addressOf(id: UUID): String = directory.points.getValue(id).email!!

    private fun command(
        recipient: UUID,
        organiser: UUID = person(),
        method: String = "REQUEST",
        sequence: Int = 0,
        messageId: String = "mi-" + UUID.randomUUID().toString().replace("-", ""),
    ) = CalendarInviteRequested(
        messageId = messageId,
        firmId = UUID.randomUUID().toString(),
        meetingId = UUID.randomUUID().toString(),
        recipientId = recipient.toString(),
        method = method,
        sequence = sequence,
        title = "Годишна декларация, преглед",
        start = Instant.parse("2027-01-12T08:00:00Z"),
        end = Instant.parse("2027-01-12T09:00:00Z"),
        timeZone = "Europe/Sofia",
        location = "Office 4",
        videoUrl = "https://meet.example.test/room/1",
        organiserId = organiser.toString(),
        attendees = listOf(InviteAttendee(recipient.toString(), "needs_action"), InviteAttendee(UUID.randomUUID().toString(), "accepted")),
        reminders = listOf(15),
        viewLink = "http://localhost:8082/firm/calendar",
        acceptLink = "http://localhost:8082/calendar/respond?token=aaa.bbb",
        declineLink = "http://localhost:8082/calendar/respond?token=ccc.ddd",
    )

    private fun deliver(
        command: CalendarInviteRequested,
        deliveries: Long = 1,
    ) = listener.onEvent(
        Event("notify.calendar_invite.requested", json.writeValueAsBytes(command), UUID.randomUUID().toString(), deliveries),
    )

    @Test
    fun `an invitation is one mail with the ics attached, in the recipient's language, with the answer links`() {
        val guest = person()
        val organiser = person()
        preferences.save(PreferenceEntity(guest, "en", null, null), Instant.parse("2026-12-16T10:00:00Z"))
        val request = command(guest, organiser, sequence = 2)
        deliver(request)
        deliver(request, deliveries = 2)

        val mail = email.to(addressOf(guest)).single()
        mail.subject shouldBe "Meeting invitation"
        mail.text shouldContain "12.01.2027"
        mail.text shouldContain "http://localhost:8082/calendar/respond?token=aaa.bbb"
        mail.text shouldContain "http://localhost:8082/calendar/respond?token=ccc.ddd"
        mail.text shouldNotContain "Годишна декларация"
        val ics = mail.attachments.single().let { it.copy(content = it.content.replace("\r\n ", "")) }
        ics.filename shouldBe "invite.ics"
        ics.contentType shouldBe "text/calendar; method=REQUEST; charset=UTF-8"
        ics.content shouldContain "METHOD:REQUEST"
        ics.content shouldContain "SEQUENCE:2"
        ics.content shouldContain "UID:${request.meetingId}@calendar.taxfiller"
        ics.content shouldContain "ORGANIZER:mailto:${addressOf(organiser)}"
        ics.content shouldContain "PARTSTAT=NEEDS-ACTION;RSVP=TRUE:mailto:${addressOf(guest)}"
        ics.content shouldContain "DTSTART;TZID=Europe/Sofia:20270112T100000"
        val row = messageLog.find(request.messageId)!!
        row.status shouldBe "sent"
        row.template shouldBe "meeting_invite"
        row.recipientUserId shouldBe guest
        row.locale shouldBe "en"
    }

    @Test
    fun `a cancellation sends the cancelled mail with a CANCEL ics, in Bulgarian by default`() {
        val guest = person()
        deliver(command(guest, method = "CANCEL", sequence = 3))
        val mail = email.to(addressOf(guest)).single()
        mail.subject shouldBe "Срещата е отменена"
        mail.attachments.single().content shouldContain "METHOD:CANCEL"
        mail.attachments.single().content shouldContain "STATUS:CANCELLED"
    }

    @Test
    fun `an organiser without an address is written by account id and the mail still goes out`() {
        val guest = person()
        val organiser = UUID.randomUUID()
        deliver(command(guest, organiser))
        email
            .to(addressOf(guest))
            .single()
            .attachments
            .single()
            .content
            .replace("\r\n ", "") shouldContain "ORGANIZER:urn:uuid:$organiser"
    }

    @Test
    fun `nothing goes out while the flag is off, to an account without an address or for a malformed command`() {
        val guest = person()
        flags.off.add(FeatureFlags.NOTIFICATIONS)
        service.handle(command(guest)) shouldBe CalendarInviteOutcome.FLAG_OFF
        flags.off.clear()
        service.handle(command(UUID.randomUUID())) shouldBe CalendarInviteOutcome.NO_ADDRESS
        service.handle(command(guest).copy(timeZone = "Nowhere/Land")) shouldBe CalendarInviteOutcome.MALFORMED
        service.handle(command(guest).copy(method = "PUBLISH")) shouldBe CalendarInviteOutcome.MALFORMED
        service.handle(command(guest).copy(recipientId = "not-an-id")) shouldBe CalendarInviteOutcome.MALFORMED
        listener.onEvent(Event("notify.calendar_invite.requested", "{not json".toByteArray(), "x", 1))
        email.to(addressOf(guest)).shouldBeEmpty()
    }

    @Test
    fun `identity away throws for a redelivery, and the next delivery sends once`() {
        val guest = person()
        val request = command(guest)
        directory.real = RecipientDirectory { throw RecipientDirectoryUnavailableException("identity_unreachable", silent = true) }
        shouldThrow<RecipientDirectoryUnavailableException> { deliver(request) }
        email.to(addressOf(guest)).shouldBeEmpty()
        directory.real = null
        deliver(request, deliveries = 2)
        email.to(addressOf(guest)) shouldHaveSize 1
    }

    @Test
    fun `a newer schema version with unknown fields is read`() {
        val guest = person()
        val tree = json.valueToTree<com.fasterxml.jackson.databind.node.ObjectNode>(command(guest))
        tree.put("schemaVersion", 2).put("futureField", "ignored")
        listener.onEvent(Event("notify.calendar_invite.requested", json.writeValueAsBytes(tree), "x", 1))
        email.to(addressOf(guest)) shouldHaveSize 1
    }
}
