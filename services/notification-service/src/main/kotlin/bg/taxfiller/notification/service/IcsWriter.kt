package bg.taxfiller.notification.service

import java.time.Instant
import java.time.LocalDateTime
import java.time.ZoneId
import java.time.ZoneOffset
import java.time.format.DateTimeFormatter
import java.time.format.TextStyle
import java.time.zone.ZoneOffsetTransitionRule
import java.util.Locale
import java.util.TimeZone

/** One person of an invitation: the calendar address ([uri]: `mailto:` or, when no address is known, `urn:uuid:`) and the answer so far. */
data class IcsParty(
    val uri: String,
    val partStat: String = NEEDS_ACTION,
) {
    companion object {
        const val NEEDS_ACTION = "NEEDS-ACTION"
    }
}

/** What an iCalendar invitation says about one meeting (RFC 5545 and the iTIP `REQUEST` / `CANCEL` methods of RFC 5546). */
data class IcsEvent(
    val uid: String,
    /** `REQUEST` or `CANCEL`. */
    val method: String,
    val sequence: Int,
    val stamp: Instant,
    val start: Instant,
    val end: Instant,
    val zone: ZoneId,
    val summary: String,
    val location: String?,
    val url: String?,
    val description: String?,
    val organiser: IcsParty,
    val attendees: List<IcsParty>,
    /** Minutes before the start; one `VALARM` each. */
    val reminders: List<Int>,
    val alarmText: String,
)

/**
 * Writes the `.ics` of a meeting invitation: `VCALENDAR` with `METHOD`, a `VTIMEZONE` for the meeting's zone (made from
 * the zone's rules, so `Europe/Sofia` has its summer and winter time), and one `VEVENT` whose `UID` is stable and whose
 * `SEQUENCE` rises with every change. Text values are escaped (`\`, `;`, `,`, line breaks) and lines are folded at 75
 * octets on a character boundary, with CRLF line ends, as the RFC asks.
 */
class IcsWriter {
    fun write(event: IcsEvent): String {
        val lines = mutableListOf("BEGIN:VCALENDAR", "PRODID:-//taxfiller//calendar//EN", "VERSION:2.0", "CALSCALE:GREGORIAN")
        lines += "METHOD:${event.method}"
        lines += timeZone(event.zone, event.start)
        lines += eventLines(event)
        lines += "END:VCALENDAR"
        return lines.joinToString(separator = "") { fold(it) + CRLF }
    }

    private fun eventLines(event: IcsEvent): List<String> {
        val zone = event.zone
        val lines = mutableListOf("BEGIN:VEVENT", "UID:${event.uid}", "DTSTAMP:${utc(event.stamp)}", "SEQUENCE:${event.sequence}")
        lines += "DTSTART;TZID=${zone.id}:${local(event.start, zone)}"
        lines += "DTEND;TZID=${zone.id}:${local(event.end, zone)}"
        lines += "SUMMARY:${escape(event.summary)}"
        event.location?.let { lines += "LOCATION:${escape(it)}" }
        event.url?.let { lines += "URL:${uriValue(it)}" }
        event.description?.let { lines += "DESCRIPTION:${escape(it)}" }
        lines += "ORGANIZER:${event.organiser.uri}"
        event.attendees.forEach { lines += attendee(it, event.method) }
        lines += if (event.method == CANCEL) "STATUS:CANCELLED" else "STATUS:CONFIRMED"
        lines += "TRANSP:OPAQUE"
        if (event.method != CANCEL) event.reminders.forEach { lines += alarm(it, event.alarmText) }
        lines += "END:VEVENT"
        return lines
    }

    private fun attendee(
        party: IcsParty,
        method: String,
    ): String {
        val rsvp = if (method == CANCEL) "" else ";RSVP=TRUE"
        return "ATTENDEE;CUTYPE=INDIVIDUAL;ROLE=REQ-PARTICIPANT;PARTSTAT=${party.partStat}$rsvp:${party.uri}"
    }

    private fun alarm(
        minutes: Int,
        text: String,
    ): List<String> =
        listOf(
            "BEGIN:VALARM",
            "ACTION:DISPLAY",
            "DESCRIPTION:${escape(text)}",
            "TRIGGER:${if (minutes == 0) "PT0M" else "-PT${minutes}M"}",
            "END:VALARM",
        )

    /** The `VTIMEZONE` of [zone], from its yearly rules at [around] (a zone without any gets one fixed `STANDARD` offset). */
    private fun timeZone(
        zone: ZoneId,
        around: Instant,
    ): List<String> {
        val rules = zone.rules
        val lines = mutableListOf("BEGIN:VTIMEZONE", "TZID:${zone.id}")
        val yearly = rules.transitionRules
        if (yearly.isEmpty()) {
            val offset = rules.getOffset(around)
            lines += component(STANDARD, "19700101T000000", offset, offset, zone, false, null)
        } else {
            val standard = rules.getStandardOffset(around)
            yearly.forEach { rule ->
                val daylight = rule.offsetAfter != standard
                val kind = if (daylight) DAYLIGHT else STANDARD
                lines +=
                    component(
                        kind,
                        local(rule.createTransition(EPOCH_YEAR).dateTimeBefore),
                        rule.offsetBefore,
                        rule.offsetAfter,
                        zone,
                        daylight,
                        rule,
                    )
            }
        }
        lines += "END:VTIMEZONE"
        return lines
    }

    @Suppress("LongParameterList") // the properties of one VTIMEZONE component
    private fun component(
        kind: String,
        start: String,
        from: ZoneOffset,
        to: ZoneOffset,
        zone: ZoneId,
        daylight: Boolean,
        rule: ZoneOffsetTransitionRule?,
    ): List<String> {
        val name = TimeZone.getTimeZone(zone).getDisplayName(daylight, TimeZone.SHORT, Locale.ENGLISH)
        val lines =
            mutableListOf("BEGIN:$kind", "DTSTART:$start", "TZOFFSETFROM:${offset(from)}", "TZOFFSETTO:${offset(to)}", "TZNAME:$name")
        rule?.let { lines += "RRULE:FREQ=YEARLY;BYMONTH=${it.month.value};${days(it)}" }
        lines += "END:$kind"
        return lines
    }

    /** The day part of a yearly rule: `BYDAY=-1SU` (last Sunday) or a week of month days with the weekday. */
    private fun days(rule: ZoneOffsetTransitionRule): String {
        val indicator = rule.dayOfMonthIndicator
        val weekday =
            rule.dayOfWeek
                ?.getDisplayName(TextStyle.SHORT, Locale.ENGLISH)
                ?.take(2)
                ?.uppercase()
        return when {
            weekday == null -> "BYMONTHDAY=$indicator"
            indicator == -1 || indicator + WEEK_SPAN == rule.month.maxLength() -> "BYDAY=-1$weekday"
            indicator > 0 -> "BYMONTHDAY=${(indicator..indicator + WEEK_SPAN).joinToString(",")};BYDAY=$weekday"
            else -> "BYMONTHDAY=${(indicator - WEEK_SPAN..indicator).joinToString(",")};BYDAY=$weekday"
        }
    }

    private fun offset(offset: ZoneOffset): String {
        val total = offset.totalSeconds
        val sign = if (total < 0) "-" else "+"
        val abs = kotlin.math.abs(total)
        return "%s%02d%02d".format(sign, abs / SECONDS_PER_HOUR, abs % SECONDS_PER_HOUR / SECONDS_PER_MINUTE)
    }

    private fun utc(at: Instant): String = UTC_FORMAT.format(at.atZone(ZoneOffset.UTC))

    private fun local(
        at: Instant,
        zone: ZoneId,
    ): String = LOCAL_FORMAT.format(at.atZone(zone))

    private fun local(at: LocalDateTime): String = LOCAL_FORMAT.format(at)

    /** A URI value: no escaping applies, but nothing that would end the line. */
    private fun uriValue(uri: String): String = uri.filter { it.code > SPACE && it.code != DELETE }

    companion object {
        const val CANCEL = "CANCEL"
        private const val CRLF = "\r\n"
        private const val STANDARD = "STANDARD"
        private const val DAYLIGHT = "DAYLIGHT"
        private const val EPOCH_YEAR = 1970
        private const val WEEK_SPAN = 6
        private const val SECONDS_PER_HOUR = 3600
        private const val SECONDS_PER_MINUTE = 60
        private const val SPACE = 0x20
        private const val DELETE = 0x7f
        private const val MAX_OCTETS = 75
        private val UTC_FORMAT = DateTimeFormatter.ofPattern("yyyyMMdd'T'HHmmss'Z'")
        private val LOCAL_FORMAT = DateTimeFormatter.ofPattern("yyyyMMdd'T'HHmmss")

        /** RFC 5545 section 3.3.11: `\`, `;` and `,` get a backslash, line breaks become `\n`, other control characters go. */
        fun escape(text: String): String {
            val out = StringBuilder()
            var previousReturn = false
            for (c in text) {
                when {
                    c == '\n' && previousReturn -> Unit
                    c == '\n' || c == '\r' -> out.append("\\n")
                    c == '\\' -> out.append("\\\\")
                    c == ';' -> out.append("\\;")
                    c == ',' -> out.append("\\,")
                    c.code < SPACE && c != '\t' -> Unit
                    else -> out.append(c)
                }
                previousReturn = c == '\r'
            }
            return out.toString()
        }

        /**
         * RFC 5545 section 3.1: a line is at most 75 octets; the rest follows on lines that start with one space. A
         * UTF-8 character is never split. Returns the lines joined with CRLF (no final CRLF).
         */
        fun fold(line: String): String {
            if (line.toByteArray(Charsets.UTF_8).size <= MAX_OCTETS) return line
            val parts = mutableListOf<String>()
            val current = StringBuilder()
            var octets = 0
            var limit = MAX_OCTETS
            var i = 0
            while (i < line.length) {
                val cp = line.codePointAt(i)
                val chunk = String(Character.toChars(cp))
                val size = chunk.toByteArray(Charsets.UTF_8).size
                if (octets + size > limit) {
                    parts += current.toString()
                    current.setLength(0)
                    octets = 0
                    limit = MAX_OCTETS - 1
                }
                current.append(chunk)
                octets += size
                i += Character.charCount(cp)
            }
            parts += current.toString()
            return parts.joinToString(CRLF + " ")
        }
    }
}
