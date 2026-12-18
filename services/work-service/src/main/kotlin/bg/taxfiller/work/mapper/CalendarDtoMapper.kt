package bg.taxfiller.work.mapper

import bg.taxfiller.work.dto.AttendeeDto
import bg.taxfiller.work.dto.CalendarItemDto
import bg.taxfiller.work.dto.CalendarViewDto
import bg.taxfiller.work.dto.MeetingBody
import bg.taxfiller.work.dto.MeetingDto
import bg.taxfiller.work.model.AttendeeKind
import bg.taxfiller.work.model.AttendeeRef
import bg.taxfiller.work.model.CalendarMeeting
import bg.taxfiller.work.model.CalendarView
import bg.taxfiller.work.model.MeetingInput
import bg.taxfiller.work.model.ValidationFailedException

/** Calendar requests to the service's input and its results to the contract's shapes. */
class CalendarDtoMapper {
    fun input(body: MeetingBody): MeetingInput =
        MeetingInput(
            title = body.title,
            start = body.start,
            end = body.end,
            timeZone = body.timeZone,
            location = body.location,
            videoUrl = body.videoUrl,
            clientId = body.clientId,
            attendees = body.attendees?.map { AttendeeRef(it.accountId.orEmpty(), kind(it.kind)) },
            reminders = body.reminders,
        )

    private fun kind(code: String?): AttendeeKind =
        AttendeeKind.entries.firstOrNull { it.code == code } ?: throw ValidationFailedException("attendees", "invalid_kind")

    fun meeting(
        meeting: CalendarMeeting,
        viewer: String,
    ): MeetingDto =
        MeetingDto(
            id = meeting.id,
            organiserId = meeting.organiserId,
            clientId = meeting.clientId,
            title = meeting.title,
            start = meeting.start,
            end = meeting.end,
            timeZone = meeting.timeZone,
            location = meeting.location,
            videoUrl = meeting.videoUrl,
            reminders = meeting.reminders,
            status = meeting.status,
            sequence = meeting.sequence,
            version = meeting.version,
            attendees = meeting.attendees.map { AttendeeDto(it.accountId, it.kind.code, it.response.code, it.respondedAt) },
            myResponse = if (meeting.organiserId == viewer) "accepted" else meeting.attendee(viewer)?.response?.code,
        )

    fun view(view: CalendarView): CalendarViewDto =
        CalendarViewDto(
            view.scope.code,
            view.from.toString(),
            view.to.toString(),
            view.layers,
            view.items.map {
                CalendarItemDto(
                    it.layer,
                    it.id,
                    it.date,
                    it.endDate,
                    it.start,
                    it.end,
                    it.timeZone,
                    it.title,
                    it.status,
                    it.clientId,
                    it.memberId,
                    it.organiserId,
                    it.response,
                    it.hasVideo,
                    it.ruleKey,
                )
            },
        )
}
