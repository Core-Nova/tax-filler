package bg.taxfiller.work.controller

import bg.taxfiller.security.Principal
import bg.taxfiller.security.authz.NoPermission
import bg.taxfiller.security.authz.Requires
import bg.taxfiller.security.authz.ResourceTypes
import bg.taxfiller.work.dto.CalendarViewDto
import bg.taxfiller.work.dto.MeetingBody
import bg.taxfiller.work.dto.MeetingDto
import bg.taxfiller.work.dto.MeetingResponseBody
import bg.taxfiller.work.dto.RsvpBody
import bg.taxfiller.work.dto.RsvpResultDto
import bg.taxfiller.work.mapper.CalendarDtoMapper
import bg.taxfiller.work.mapper.RecordDtoMapper
import bg.taxfiller.work.model.CalendarLayer
import bg.taxfiller.work.model.CalendarScope
import bg.taxfiller.work.model.Response
import bg.taxfiller.work.model.ValidationFailedException
import bg.taxfiller.work.service.CalendarMeetingService
import bg.taxfiller.work.service.CalendarViewService
import bg.taxfiller.work.service.RsvpService
import jakarta.validation.Valid
import org.springframework.http.HttpStatus
import org.springframework.http.ResponseEntity
import org.springframework.web.bind.annotation.GetMapping
import org.springframework.web.bind.annotation.PathVariable
import org.springframework.web.bind.annotation.PostMapping
import org.springframework.web.bind.annotation.PutMapping
import org.springframework.web.bind.annotation.RequestBody
import org.springframework.web.bind.annotation.RequestMapping
import org.springframework.web.bind.annotation.RequestParam
import org.springframework.web.bind.annotation.RestController
import java.time.LocalDate
import java.time.format.DateTimeParseException
import java.util.UUID

/** The services the calendar routes call. */
class CalendarServices(
    val meetings: CalendarMeetingService,
    val view: CalendarViewService,
    val rsvp: RsvpService,
)

/**
 * The firm calendar (`/v1/calendar`, AF16, behind `firm.calendar`): the merged view of meetings, deadlines and absences
 * (`job.read`), meetings booked and changed with `meeting.write` (only the organiser or a partner changes or cancels), a
 * member's own answer, and the one-click answer link of an invitation (no sign-in: the signed link is the proof).
 */
@RestController
@RequestMapping("/calendar")
class CalendarController(
    private val services: CalendarServices,
    private val records: RecordDtoMapper,
    private val mapper: CalendarDtoMapper,
) {
    @GetMapping
    @Requires("job.read", resource = ResourceTypes.ACTIVE_FIRM)
    fun view(
        principal: Principal,
        @RequestParam(required = false) scope: String?,
        @RequestParam(required = false) from: String?,
        @RequestParam(required = false) to: String?,
        @RequestParam(required = false) layers: String?,
    ): CalendarViewDto {
        val chosen =
            if (scope ==
                null
            ) {
                CalendarScope.FIRM
            } else {
                CalendarScope.fromCode(scope) ?: throw ValidationFailedException("scope", "invalid")
            }
        val view = services.view.view(records.caller(principal), chosen, day(from, "from"), day(to, "to"), layersOf(layers))
        return mapper.view(view)
    }

    @PostMapping("/meetings")
    @Requires("meeting.write", resource = ResourceTypes.ACTIVE_FIRM)
    fun create(
        principal: Principal,
        @Valid @RequestBody body: MeetingBody,
    ): ResponseEntity<MeetingDto> {
        val meeting = services.meetings.create(records.caller(principal), mapper.input(body))
        return ResponseEntity.status(HttpStatus.CREATED).body(mapper.meeting(meeting, principal.subject))
    }

    @GetMapping("/meetings/{id}")
    @Requires("job.read", resource = ResourceTypes.ACTIVE_FIRM)
    fun get(
        principal: Principal,
        @PathVariable id: UUID,
    ): MeetingDto = mapper.meeting(services.meetings.get(records.caller(principal), id), principal.subject)

    @PutMapping("/meetings/{id}")
    @Requires("meeting.write", resource = ResourceTypes.ACTIVE_FIRM)
    fun replace(
        principal: Principal,
        @PathVariable id: UUID,
        @Valid @RequestBody body: MeetingBody,
    ): MeetingDto = mapper.meeting(services.meetings.update(records.caller(principal), id, mapper.input(body)), principal.subject)

    @PostMapping("/meetings/{id}/cancel")
    @Requires("meeting.write", resource = ResourceTypes.ACTIVE_FIRM)
    fun cancel(
        principal: Principal,
        @PathVariable id: UUID,
    ): MeetingDto = mapper.meeting(services.meetings.cancel(records.caller(principal), id), principal.subject)

    @PostMapping("/meetings/{id}/response")
    @Requires("job.read", resource = ResourceTypes.ACTIVE_FIRM)
    fun respond(
        principal: Principal,
        @PathVariable id: UUID,
        @Valid @RequestBody body: MeetingResponseBody,
    ): MeetingDto {
        val response = Response.fromCode(body.response) ?: throw ValidationFailedException("response", "invalid")
        return mapper.meeting(services.meetings.respond(records.caller(principal), id, response), principal.subject)
    }

    @PostMapping("/rsvp")
    @NoPermission("anonymous: the signed link token mailed to the invited person is the proof; it records one answer for one meeting")
    fun rsvp(
        @Valid @RequestBody body: RsvpBody,
    ): RsvpResultDto {
        val result = services.rsvp.answer(body.token.orEmpty())
        return RsvpResultDto(result.meetingId, result.response.code)
    }

    private fun day(
        text: String?,
        field: String,
    ): LocalDate =
        try {
            LocalDate.parse(text ?: throw ValidationFailedException(field, "required"))
        } catch (_: DateTimeParseException) {
            throw ValidationFailedException(field, "invalid")
        }

    private fun layersOf(text: String?): Set<String> {
        if (text.isNullOrBlank()) return CalendarLayer.ALL.toSet()
        val asked =
            text
                .split(',')
                .map { it.trim() }
                .filter { it.isNotEmpty() }
                .toSet()
        if (asked.isEmpty() || !CalendarLayer.ALL.containsAll(asked)) throw ValidationFailedException("layers", "invalid")
        return asked
    }
}
