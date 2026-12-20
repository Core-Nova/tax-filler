package bg.taxfiller.work

import bg.taxfiller.work.service.MeetingReminderService
import io.kotest.matchers.collections.shouldContainExactlyInAnyOrder
import io.kotest.matchers.shouldBe
import io.kotest.matchers.string.shouldNotContain
import org.junit.jupiter.api.Test
import org.springframework.beans.factory.annotation.Autowired
import java.time.temporal.ChronoUnit

/** AF16: meeting reminders: due ones go once through the notification catalogue, ids only, members and contacts apart. */
class CalendarReminderTest : CalendarTestBase() {
    @Autowired lateinit var sweeper: MeetingReminderService

    private fun soon(minutes: Long): Pair<String, String> {
        val start = TEST_NOW.plus(minutes, ChronoUnit.MINUTES).truncatedTo(ChronoUnit.SECONDS)
        return start.toString() to start.plus(30, ChronoUnit.MINUTES).toString()
    }

    @Test
    fun `a reminder goes out once when it falls due, to the organiser and everyone who has not declined, never with the title`() {
        val firm = newFirm()
        val organiser = accountant(firm)
        val accepted = accountant(firm).also { joined(it) }
        val declined = accountant(firm).also { joined(it) }
        val client = someone()
        val contact = contact(firm, client, listOf("upload"))
        val (start, end) = soon(10)
        val id =
            post(
                "calendar/meetings",
                organiser,
                meetingBody(
                    start,
                    end,
                    mapOf(
                        "title" to "Private title example",
                        "clientId" to client,
                        "reminders" to listOf(15, 1),
                        "attendees" to listOf(attendee(accepted), attendee(declined), attendee(contact, "contact")),
                    ),
                ),
            ).body!!["id"].asText()
        post("calendar/meetings/$id/response", declined, mapOf("response" to "declined")).status shouldBe 200
        reminders(id).size shouldBe 0

        sweeper.sweep() shouldBe 1
        val sent = reminders(id)
        sent.map { it["eventKey"].asText() } shouldContainExactlyInAnyOrder listOf("work.meeting.reminder", "work.meeting.reminder_contact")
        sent.first { it["eventKey"].asText() == "work.meeting.reminder" }["recipientIds"].map { it.asText() } shouldContainExactlyInAnyOrder
            listOf(organiser.sub, accepted.sub)
        sent.first { it["eventKey"].asText() == "work.meeting.reminder_contact" }["recipientIds"].map { it.asText() } shouldBe
            listOf(contact.sub)
        sent.associate { it["eventKey"].asText() to it["recipientAudience"].asText() } shouldBe
            mapOf("work.meeting.reminder" to "member", "work.meeting.reminder_contact" to "contact")
        sent.forEach {
            it["refs"].properties().map { (k, _) -> k } shouldBe listOf("meetingId")
            it.toString() shouldNotContain "Private title"
        }

        // the sweep again, a minute later: nothing more for the same reminder
        sweeper.sweep() shouldBe 0
        reminders(id).size shouldBe 2
    }

    @Test
    fun `a meeting that is cancelled, already started or far off is not reminded, and a moved one is reminded at its new time`() {
        val firm = newFirm()
        val organiser = accountant(firm)
        val (start, end) = soon(10)
        val cancelled =
            post(
                "calendar/meetings",
                organiser,
                meetingBody(start, end, mapOf("reminders" to listOf(15))),
            ).body!!["id"].asText()
        post("calendar/meetings/$cancelled/cancel", organiser, emptyMap<String, Any>())
        val (past, pastEnd) = soon(-5)
        val started =
            post(
                "calendar/meetings",
                organiser,
                meetingBody(past, pastEnd, mapOf("reminders" to listOf(15))),
            ).body!!["id"].asText()
        val (far, farEnd) = soon(60 * 24 * 3)
        val later = post("calendar/meetings", organiser, meetingBody(far, farEnd, mapOf("reminders" to listOf(15)))).body!!["id"].asText()
        sweeper.sweep()
        reminders(cancelled).size shouldBe 0
        reminders(started).size shouldBe 0
        reminders(later).size shouldBe 0

        // the far meeting moves to a time that makes its reminder due; moved again, it is reminded once more
        val (near, nearEnd) = soon(12)
        put("calendar/meetings/$later", organiser, null, meetingBody(near, nearEnd, mapOf("reminders" to listOf(15)))).status shouldBe 200
        sweeper.sweep()
        reminders(later).size shouldBe 1
        val (nearer, nearerEnd) = soon(11)
        put("calendar/meetings/$later", organiser, null, meetingBody(nearer, nearerEnd, mapOf("reminders" to listOf(15)))).status shouldBe
            200
        sweeper.sweep()
        reminders(later).size shouldBe 2
    }
}
