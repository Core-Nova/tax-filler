package bg.taxfiller.work.dto

import com.fasterxml.jackson.annotation.JsonInclude
import jakarta.validation.Valid
import jakarta.validation.constraints.NotBlank
import jakarta.validation.constraints.NotNull
import jakarta.validation.constraints.Size
import java.time.Instant
import java.util.UUID

/** One invited account in a meeting request: [kind] is `member` or `contact` (a portal contact of the meeting's client). */
data class AttendeeBody(
    @field:NotBlank @field:Size(max = 64) val accountId: String? = null,
    @field:NotBlank val kind: String? = null,
)

/**
 * `MeetingBody`: the whole meeting, for a create and for a replace. [timeZone] defaults to Europe/Sofia; [videoUrl] must
 * be `https`; [reminders] are minutes before the start (at most five, 0 to 10080); the organiser is the caller and is not listed.
 */
data class MeetingBody(
    @field:NotBlank @field:Size(max = 200) val title: String? = null,
    @field:NotNull val start: Instant? = null,
    @field:NotNull val end: Instant? = null,
    @field:Size(max = 64) val timeZone: String? = null,
    @field:Size(max = 200) val location: String? = null,
    @field:Size(max = 2000) val videoUrl: String? = null,
    val clientId: UUID? = null,
    @field:Valid val attendees: List<AttendeeBody>? = null,
    val reminders: List<Int>? = null,
)

/** `MeetingResponseBody`: the caller's own answer: `accepted`, `declined` or `tentative`. */
data class MeetingResponseBody(
    @field:NotBlank val response: String? = null,
)

/** `RsvpBody`: the token of a one-click answer link. */
data class RsvpBody(
    @field:NotBlank @field:Size(max = 1024) val token: String? = null,
)

data class AttendeeDto(
    val accountId: String,
    val kind: String,
    val response: String,
    @field:JsonInclude(JsonInclude.Include.NON_NULL) val respondedAt: Instant?,
)

/** `Meeting`: a calendar meeting; [myResponse] is the caller's answer (`accepted` for the organiser), absent when they are neither. */
@JsonInclude(JsonInclude.Include.NON_NULL)
data class MeetingDto(
    val id: UUID,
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
    val attendees: List<AttendeeDto>,
    val myResponse: String?,
)

/** One entry of the calendar view; which members are set depends on [layer] (`meetings`, `deadlines`, `absences`). */
@JsonInclude(JsonInclude.Include.NON_NULL)
data class CalendarItemDto(
    val layer: String,
    val id: String,
    val date: String,
    val endDate: String?,
    val start: Instant?,
    val end: Instant?,
    val timeZone: String?,
    val title: String?,
    val status: String?,
    val clientId: String?,
    val memberId: String?,
    val organiserId: String?,
    val response: String?,
    val hasVideo: Boolean?,
    val ruleKey: String?,
)

data class CalendarViewDto(
    val scope: String,
    val from: String,
    val to: String,
    val layers: List<String>,
    val items: List<CalendarItemDto>,
)

/** `RsvpResult`: the answer a link recorded. */
data class RsvpResultDto(
    val meetingId: UUID,
    val response: String,
)
