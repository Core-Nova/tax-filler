package bg.taxfiller.work.dto

import com.fasterxml.jackson.annotation.JsonInclude
import jakarta.validation.Valid
import jakarta.validation.constraints.Max
import jakarta.validation.constraints.Min
import jakarta.validation.constraints.NotBlank
import jakarta.validation.constraints.NotNull
import jakarta.validation.constraints.Size
import java.time.Instant
import java.util.UUID

/** `BookingSettings`: the firm's slot rules. */
data class BookingSettingsDto(
    @field:NotNull @field:Min(10) @field:Max(240) val slotMinutes: Int? = null,
    @field:NotNull @field:Min(0) @field:Max(120) val bufferMinutes: Int? = null,
    @field:NotNull @field:Min(1) @field:Max(12) val horizonWeeks: Int? = null,
    @field:NotNull @field:Min(0) @field:Max(168) val noticeHours: Int? = null,
    @field:NotNull @field:Min(0) @field:Max(168) val cancelHours: Int? = null,
)

/** `WorkInterval`: one working interval of an ISO weekday (1 Monday to 7 Sunday), in minutes from midnight in Europe/Sofia. */
data class WorkIntervalDto(
    @field:NotNull @field:Min(1) @field:Max(7) val weekday: Int? = null,
    @field:NotNull @field:Min(0) @field:Max(1439) val startMinute: Int? = null,
    @field:NotNull @field:Min(1) @field:Max(1440) val endMinute: Int? = null,
)

/** `BookingHoursBody`: a member's whole week. */
data class BookingHoursBody(
    @field:Valid @field:Size(max = 28) val intervals: List<WorkIntervalDto>? = null,
)

data class MemberHoursSetDto(
    val memberId: String,
    val intervals: List<WorkIntervalDto>,
)

/** `BookingSetup`: the settings (and whether the firm set them), and every member's hours. */
data class BookingSetupDto(
    val settings: BookingSettingsDto,
    val custom: Boolean,
    val members: List<MemberHoursSetDto>,
)

/** `BookingSlot`: a free slot of one team member; [role] is `lead`, `backup` or `team`. */
data class BookingSlotDto(
    val start: Instant,
    val end: Instant,
    val memberId: String,
    val role: String,
)

data class BookingSlotsDto(
    val settings: BookingSettingsDto,
    val timeZone: String,
    val slots: List<BookingSlotDto>,
)

/** `BookingRequest`: the slot picked, by its member and start; [topic] is a short subject of the contact's own. */
data class BookingRequestBody(
    val clientId: UUID? = null,
    @field:NotBlank @field:Size(max = 64) val memberId: String? = null,
    @field:NotNull val start: Instant? = null,
    @field:Size(max = 80) val topic: String? = null,
)

/** `RescheduleRequest`: the new slot. */
data class RescheduleBody(
    @field:NotBlank @field:Size(max = 64) val memberId: String? = null,
    @field:NotNull val start: Instant? = null,
)

/** `Booking`: a booking of the contact; [meetingId] is the calendar meeting and the invitation's UID. */
@JsonInclude(JsonInclude.Include.NON_NULL)
data class BookingDto(
    val id: UUID,
    val meetingId: UUID,
    val clientId: UUID,
    val memberId: String,
    val start: Instant,
    val end: Instant,
    val timeZone: String,
    val status: String,
    val changeUntil: Instant,
    val canChange: Boolean,
)

data class BookingListDto(
    val items: List<BookingDto>,
)
