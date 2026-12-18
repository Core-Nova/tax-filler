package bg.taxfiller.work.mapper

import bg.taxfiller.work.dto.BookingDto
import bg.taxfiller.work.dto.BookingSettingsDto
import bg.taxfiller.work.dto.BookingSetupDto
import bg.taxfiller.work.dto.BookingSlotDto
import bg.taxfiller.work.dto.BookingSlotsDto
import bg.taxfiller.work.dto.MemberHoursSetDto
import bg.taxfiller.work.dto.WorkIntervalDto
import bg.taxfiller.work.model.BookingRules
import bg.taxfiller.work.model.BookingSettings
import bg.taxfiller.work.model.BookingSetup
import bg.taxfiller.work.model.BookingView
import bg.taxfiller.work.model.OfferedSlots
import bg.taxfiller.work.model.WorkInterval

/** Booking requests to the service's input and its results to the contract's shapes. */
class BookingDtoMapper {
    fun settings(body: BookingSettingsDto): BookingSettings =
        BookingSettings(body.slotMinutes!!, body.bufferMinutes!!, body.horizonWeeks!!, body.noticeHours!!, body.cancelHours!!)

    fun settings(value: BookingSettings) =
        BookingSettingsDto(value.slotMinutes, value.bufferMinutes, value.horizonWeeks, value.noticeHours, value.cancelHours)

    fun intervals(body: List<WorkIntervalDto>?): List<WorkInterval> =
        body.orEmpty().map { WorkInterval(it.weekday!!, it.startMinute!!, it.endMinute!!) }

    fun setup(setup: BookingSetup): BookingSetupDto =
        BookingSetupDto(
            settings(setup.settings),
            setup.custom,
            setup.hours.map { (member, list) ->
                MemberHoursSetDto(member, list.map { WorkIntervalDto(it.weekday, it.startMinute, it.endMinute) })
            },
        )

    fun slots(offered: OfferedSlots): BookingSlotsDto =
        BookingSlotsDto(
            settings(offered.settings),
            BookingRules.ZONE.id,
            offered.slots.map { BookingSlotDto(it.start, it.end, it.memberId, it.role.code) },
        )

    fun booking(view: BookingView): BookingDto =
        BookingDto(
            view.booking.id,
            view.booking.meetingId,
            view.booking.clientId,
            view.booking.memberId,
            view.booking.start,
            view.booking.end,
            BookingRules.ZONE.id,
            view.booking.status,
            view.changeUntil,
            view.canChange,
        )
}
