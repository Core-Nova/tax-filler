package bg.taxfiller.work.model

import java.net.URI
import java.net.URISyntaxException
import java.time.DateTimeException
import java.time.Duration
import java.time.Instant
import java.time.LocalDate
import java.time.ZoneId
import java.util.UUID

/** A person's answer to a meeting invitation (RFC 5546 `PARTSTAT`). */
enum class Response(
    val code: String,
) {
    NEEDS_ACTION("needs_action"),
    ACCEPTED("accepted"),
    DECLINED("declined"),
    TENTATIVE("tentative"),
    ;

    companion object {
        fun fromCode(code: String?): Response? = entries.firstOrNull { it.code == code }
    }
}

/** Who an invited account is: a member of the firm, or a contact of the meeting's client. */
enum class AttendeeKind(
    val code: String,
) {
    MEMBER("member"),
    CONTACT("contact"),
    ;

    companion object {
        fun fromCode(code: String): AttendeeKind = entries.first { it.code == code }
    }
}

/** One invited account (the organiser is not listed) and its answer. */
data class MeetingAttendee(
    val accountId: String,
    val kind: AttendeeKind,
    val response: Response = Response.NEEDS_ACTION,
    val respondedAt: Instant? = null,
)

/** A meeting is `scheduled` or `cancelled` (kept, so its invitations can be withdrawn and its history read). */
object MeetingStatus {
    const val SCHEDULED = "scheduled"
    const val CANCELLED = "cancelled"
}

/**
 * A calendar meeting (AF16). [start] and [end] are instants; [timeZone] is the zone the people see them in (the firm's
 * Europe/Sofia unless set). [sequence] rises on every change to what an invitation says (time, place, link, title,
 * attendees), so a calendar replaces the older copy; the id is the invitation's UID. [reminders] are minutes before
 * the start. The title is sealed: never in an event or a log.
 */
data class CalendarMeeting(
    val id: UUID,
    val firmId: UUID,
    val organiserId: String,
    val clientId: UUID?,
    val title: String,
    val start: Instant,
    val end: Instant,
    val timeZone: String,
    val location: String?,
    val videoUrl: String?,
    val reminders: List<Int>,
    val status: String,
    val sequence: Int,
    val version: Int,
    val attendees: List<MeetingAttendee>,
    val createdAt: Instant,
    val updatedAt: Instant,
) {
    val cancelled: Boolean get() = status == MeetingStatus.CANCELLED

    /** Whether [account] organises the meeting or is invited to it. */
    fun involves(account: String): Boolean = organiserId == account || attendees.any { it.accountId == account }

    fun attendee(account: String): MeetingAttendee? = attendees.firstOrNull { it.accountId == account }
}

/** What a create or an edit asks for, checked by [CalendarRules] (null fields of an edit stay as they were). */
data class MeetingInput(
    val title: String?,
    val start: Instant?,
    val end: Instant?,
    val timeZone: String?,
    val location: String?,
    val videoUrl: String?,
    val clientId: UUID?,
    val attendees: List<AttendeeRef>?,
    val reminders: List<Int>?,
)

/** An invited account named in a request. */
data class AttendeeRef(
    val accountId: String,
    val kind: AttendeeKind,
)

/** The pure rules of a calendar meeting: field limits, the https link and the reminder list. Throws [ValidationFailedException]. */
object CalendarRules {
    const val DEFAULT_ZONE = "Europe/Sofia"
    const val MAX_TITLE = 200
    const val MAX_PLACE = 200
    const val MAX_LINK = 2000
    const val MAX_REMINDERS = 5
    const val MAX_REMINDER_MINUTES = 10080
    const val MAX_ATTENDEES = 50
    val MAX_LENGTH: Duration = Duration.ofDays(14)

    fun title(value: String?): String {
        val text = value?.trim().orEmpty()
        if (text.isEmpty()) throw ValidationFailedException("title", "required")
        if (text.length > MAX_TITLE) throw ValidationFailedException("title", "too_long")
        return text
    }

    fun zone(value: String?): String {
        val id = value?.trim()?.takeIf { it.isNotEmpty() } ?: return DEFAULT_ZONE
        return try {
            ZoneId.of(id).id
        } catch (_: DateTimeException) {
            throw ValidationFailedException("timeZone", "invalid")
        }
    }

    fun period(
        start: Instant?,
        end: Instant?,
    ) {
        if (start == null) throw ValidationFailedException("start", "required")
        if (end == null) throw ValidationFailedException("end", "required")
        if (!end.isAfter(start)) throw ValidationFailedException("end", "before_start")
        if (Duration.between(start, end) > MAX_LENGTH) throw ValidationFailedException("end", "too_long")
    }

    fun place(value: String?): String? {
        val text = value?.trim()?.takeIf { it.isNotEmpty() } ?: return null
        if (text.length > MAX_PLACE) throw ValidationFailedException("location", "too_long")
        return text
    }

    /** An `https` URL with a host and no credentials (a video room); anything else is 400 `invalid`. */
    fun videoUrl(value: String?): String? {
        val text = value?.trim()?.takeIf { it.isNotEmpty() } ?: return null
        if (text.length > MAX_LINK) throw ValidationFailedException("videoUrl", "too_long")
        val uri =
            try {
                URI(text)
            } catch (_: URISyntaxException) {
                throw ValidationFailedException("videoUrl", "invalid")
            }
        val valid = uri.scheme.equals("https", ignoreCase = true) && !uri.host.isNullOrBlank() && uri.userInfo == null
        if (!valid || text.any { it.isWhitespace() || it.isISOControl() }) throw ValidationFailedException("videoUrl", "invalid")
        return text
    }

    /** Minutes before the start: distinct, 0 to a week, at most five, sorted. */
    fun reminders(value: List<Int>?): List<Int> {
        val minutes = value.orEmpty().distinct().sorted()
        if (minutes.size > MAX_REMINDERS) throw ValidationFailedException("reminders", "too_many")
        if (minutes.any { it < 0 || it > MAX_REMINDER_MINUTES }) throw ValidationFailedException("reminders", "out_of_range")
        return minutes
    }

    fun attendeeCount(refs: List<AttendeeRef>) {
        if (refs.size > MAX_ATTENDEES) throw ValidationFailedException("attendees", "too_many")
    }
}

/** The layers of the calendar view: what each item is. */
object CalendarLayer {
    const val MEETINGS = "meetings"
    const val DEADLINES = "deadlines"
    const val ABSENCES = "absences"
    val ALL = listOf(MEETINGS, DEADLINES, ABSENCES)
}

/** One entry of the calendar view; which fields are set depends on [layer]. Dates are ISO days, times instants. */
data class CalendarItem(
    val layer: String,
    val id: String,
    /** The first day it covers (the meeting's day in its zone, the deadline's due date, the absence's first day). */
    val date: String,
    val endDate: String? = null,
    val start: Instant? = null,
    val end: Instant? = null,
    val timeZone: String? = null,
    val title: String? = null,
    val status: String? = null,
    val clientId: String? = null,
    val memberId: String? = null,
    val organiserId: String? = null,
    val response: String? = null,
    val hasVideo: Boolean? = null,
    val ruleKey: String? = null,
)

/** What a calendar view shows: the firm's, or only what concerns the caller. */
enum class CalendarScope(
    val code: String,
) {
    FIRM("firm"),
    ME("me"),
    ;

    companion object {
        fun fromCode(code: String?): CalendarScope? = entries.firstOrNull { it.code == code }
    }
}

/** The calendar of a date range with the layers asked for, sorted by day and time. */
data class CalendarView(
    val scope: CalendarScope,
    val from: LocalDate,
    val to: LocalDate,
    val layers: List<String>,
    val items: List<CalendarItem>,
)
