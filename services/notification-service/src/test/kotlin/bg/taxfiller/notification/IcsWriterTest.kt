package bg.taxfiller.notification

import bg.taxfiller.notification.service.IcsEvent
import bg.taxfiller.notification.service.IcsParty
import bg.taxfiller.notification.service.IcsWriter
import io.kotest.matchers.collections.shouldContain
import io.kotest.matchers.collections.shouldNotContain
import io.kotest.matchers.shouldBe
import io.kotest.matchers.string.shouldContain
import io.kotest.matchers.string.shouldEndWith
import io.kotest.matchers.string.shouldNotContain
import org.junit.jupiter.api.Test
import java.time.Instant
import java.time.ZoneId

/** AF16: the `.ics` of a meeting (RFC 5545 and iTIP): escaping, folding at 75 octets, stable UID, SEQUENCE, VTIMEZONE, CANCEL. */
class IcsWriterTest {
    private val writer = IcsWriter()

    @Suppress("LongParameterList") // a fixture with a default for every field
    private fun event(
        summary: String = "Среща за данъчна декларация",
        method: String = "REQUEST",
        sequence: Int = 0,
        zone: String = "Europe/Sofia",
        start: String = "2027-01-12T08:00:00Z",
        reminders: List<Int> = listOf(15, 1440),
        location: String? = "Sofia, bul. Vitosha 1; floor 2",
    ) = IcsEvent(
        uid = "5b8d2f1e-0000-4000-8000-000000000001@calendar.taxfiller",
        method = method,
        sequence = sequence,
        stamp = Instant.parse("2026-12-18T10:15:00Z"),
        start = Instant.parse(start),
        end = Instant.parse(start).plusSeconds(3600),
        zone = ZoneId.of(zone),
        summary = summary,
        location = location,
        url = "https://meet.example.test/room/abc",
        description = "Details: https://app.example.test/firm/calendar",
        organiser = IcsParty("mailto:organiser@example.test"),
        attendees = listOf(IcsParty("mailto:guest@example.test"), IcsParty("urn:uuid:11111111-1111-4111-8111-111111111111", "ACCEPTED")),
        reminders = reminders,
        alarmText = "Meeting",
    )

    private fun physical(text: String): List<String> = text.removeSuffix("\r\n").split("\r\n")

    /** The logical lines: folded continuations (a line that starts with one space) joined back. */
    private fun lines(text: String): List<String> = unfolded(text)

    private fun unfolded(text: String): List<String> {
        val out = mutableListOf<String>()
        physical(text).forEach { if (it.startsWith(" ")) out[out.lastIndex] = out.last() + it.substring(1) else out += it }
        return out
    }

    @Test
    fun `a request has the calendar frame, the method, a stable uid and the sequence`() {
        val ics = writer.write(event(sequence = 3))
        ics shouldEndWith "\r\n"
        val all = lines(ics)
        all.first() shouldBe "BEGIN:VCALENDAR"
        all.last() shouldBe "END:VCALENDAR"
        all shouldContain "VERSION:2.0"
        all shouldContain "METHOD:REQUEST"
        all shouldContain "UID:5b8d2f1e-0000-4000-8000-000000000001@calendar.taxfiller"
        all shouldContain "SEQUENCE:3"
        all shouldContain "DTSTAMP:20261218T101500Z"
        all shouldContain "STATUS:CONFIRMED"
        all shouldContain "ORGANIZER:mailto:organiser@example.test"
        all shouldContain "ATTENDEE;CUTYPE=INDIVIDUAL;ROLE=REQ-PARTICIPANT;PARTSTAT=NEEDS-ACTION;RSVP=TRUE:mailto:guest@example.test"
        all shouldContain
            "ATTENDEE;CUTYPE=INDIVIDUAL;ROLE=REQ-PARTICIPANT;PARTSTAT=ACCEPTED;RSVP=TRUE:urn:uuid:11111111-1111-4111-8111-111111111111"
        all shouldContain "URL:https://meet.example.test/room/abc"
        // the same meeting at the next change keeps its uid and raises only the sequence
        lines(writer.write(event(sequence = 4))) shouldContain "UID:5b8d2f1e-0000-4000-8000-000000000001@calendar.taxfiller"
        lines(writer.write(event(sequence = 4))) shouldContain "SEQUENCE:4"
    }

    @Test
    fun `times are written in the meeting's zone and the zone is defined with its summer and winter time`() {
        val all = lines(writer.write(event(start = "2027-01-12T08:00:00Z")))
        all shouldContain "DTSTART;TZID=Europe/Sofia:20270112T100000"
        all shouldContain "DTEND;TZID=Europe/Sofia:20270112T110000"
        all shouldContain "TZID:Europe/Sofia"
        all shouldContain "BEGIN:STANDARD"
        all shouldContain "BEGIN:DAYLIGHT"
        all shouldContain "RRULE:FREQ=YEARLY;BYMONTH=3;BYDAY=-1SU"
        all shouldContain "RRULE:FREQ=YEARLY;BYMONTH=10;BYDAY=-1SU"
        all shouldContain "TZOFFSETFROM:+0200"
        all shouldContain "TZOFFSETTO:+0300"
        all shouldContain "TZOFFSETFROM:+0300"
        all shouldContain "TZOFFSETTO:+0200"
        // in summer the same instant-of-day shifts by the offset
        lines(writer.write(event(start = "2027-07-13T07:00:00Z"))) shouldContain "DTSTART;TZID=Europe/Sofia:20270713T100000"
    }

    @Test
    fun `a zone without daylight saving gets one fixed standard offset`() {
        val all = lines(writer.write(event(zone = "Asia/Kolkata", start = "2027-01-12T08:00:00Z")))
        all shouldContain "TZID:Asia/Kolkata"
        all shouldContain "TZOFFSETTO:+0530"
        all shouldNotContain "BEGIN:DAYLIGHT"
        all shouldContain "DTSTART;TZID=Asia/Kolkata:20270112T133000"
    }

    @Test
    fun `text is escaped and long lines are folded at 75 octets on a character boundary`() {
        val title = "Среща, на която ще обсъдим данъци; отстъпки\\ и още; всичко, което е нужно за годишната декларация на фирмата"
        val ics = writer.write(event(summary = title))
        val physical = physical(ics)
        physical.forEach { (it.toByteArray(Charsets.UTF_8).size <= 75) shouldBe true }
        physical.filter { it.startsWith(" ") }.isNotEmpty() shouldBe true
        // the folded text reads back as the escaped title, no character cut in half
        val summary = unfolded(ics).first { it.startsWith("SUMMARY:") }
        summary shouldBe "SUMMARY:" + IcsWriter.escape(title)
        summary shouldContain "\\,"
        summary shouldContain "\\;"
        summary shouldContain "\\\\"
        // a line break in the location is a literal \n, a comma and a semicolon are escaped
        unfolded(writer.write(event(location = "Room 1\nfloor 2, wing; A"))) shouldContain "LOCATION:Room 1\\nfloor 2\\, wing\\; A"
    }

    @Test
    fun `escape and fold handle line breaks, control characters and emoji`() {
        IcsWriter.escape("a\r\nb\rc\nd") shouldBe "a\\nb\\nc\\nd"
        IcsWriter.escape("a\u0000b\u0007c") shouldBe "abc"
        val emoji = "x".repeat(73) + "😀" + "tail"
        val folded = IcsWriter.fold("SUMMARY:$emoji")
        folded.split("\r\n").forEach { (it.toByteArray(Charsets.UTF_8).size <= 75) shouldBe true }
        folded.replace("\r\n ", "") shouldBe "SUMMARY:$emoji"
        IcsWriter.fold("SHORT:line") shouldBe "SHORT:line"
    }

    @Test
    fun `reminders become display alarms before the start`() {
        val all = lines(writer.write(event(reminders = listOf(0, 15, 1440))))
        all.count { it == "BEGIN:VALARM" } shouldBe 3
        all shouldContain "TRIGGER:PT0M"
        all shouldContain "TRIGGER:-PT15M"
        all shouldContain "TRIGGER:-PT1440M"
        all shouldContain "ACTION:DISPLAY"
    }

    @Test
    fun `a cancellation keeps the uid, bumps nothing by itself, says cancelled and carries no alarms or rsvp`() {
        val all = lines(writer.write(event(method = "CANCEL", sequence = 5)))
        all shouldContain "METHOD:CANCEL"
        all shouldContain "STATUS:CANCELLED"
        all shouldContain "SEQUENCE:5"
        all shouldContain "UID:5b8d2f1e-0000-4000-8000-000000000001@calendar.taxfiller"
        all shouldNotContain "BEGIN:VALARM"
        writer.write(event(method = "CANCEL")) shouldNotContain "RSVP=TRUE"
    }
}
