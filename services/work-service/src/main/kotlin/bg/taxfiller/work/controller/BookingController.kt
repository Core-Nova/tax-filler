package bg.taxfiller.work.controller

import bg.taxfiller.records.PortalRights
import bg.taxfiller.security.Principal
import bg.taxfiller.security.authz.DecidedInService
import bg.taxfiller.security.authz.Requires
import bg.taxfiller.security.authz.ResourceTypes
import bg.taxfiller.web.NotFoundException
import bg.taxfiller.work.dto.BookingDto
import bg.taxfiller.work.dto.BookingHoursBody
import bg.taxfiller.work.dto.BookingListDto
import bg.taxfiller.work.dto.BookingRequestBody
import bg.taxfiller.work.dto.BookingSettingsDto
import bg.taxfiller.work.dto.BookingSetupDto
import bg.taxfiller.work.dto.BookingSlotsDto
import bg.taxfiller.work.dto.RescheduleBody
import bg.taxfiller.work.mapper.BookingDtoMapper
import bg.taxfiller.work.mapper.RecordDtoMapper
import bg.taxfiller.work.model.ValidationFailedException
import bg.taxfiller.work.service.BookingAdminService
import bg.taxfiller.work.service.BookingService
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

/** The services the booking routes call. */
class BookingServices(
    val bookings: BookingService,
    val admin: BookingAdminService,
)

/**
 * The firm's side of the client booking link (`/v1/booking`, AF17, behind `firm.booking` and `firm.calendar`): everyone who
 * reads the firm's work reads the rules and hours, a partner (`firm.manage`) sets the rules, and a member sets their own hours
 * (a partner anyone's).
 */
@RestController
@RequestMapping("/booking")
class BookingController(
    private val services: BookingServices,
    private val records: RecordDtoMapper,
    private val mapper: BookingDtoMapper,
) {
    @GetMapping("/settings")
    @Requires("job.read", resource = ResourceTypes.ACTIVE_FIRM)
    fun get(principal: Principal): BookingSetupDto = mapper.setup(services.admin.get(records.caller(principal)))

    @PutMapping("/settings")
    @Requires("firm.manage", resource = ResourceTypes.ACTIVE_FIRM)
    fun saveSettings(
        principal: Principal,
        @Valid @RequestBody body: BookingSettingsDto,
    ): ResponseEntity<Void> {
        services.admin.saveSettings(records.caller(principal), mapper.settings(body))
        return ResponseEntity.noContent().build()
    }

    @PutMapping("/hours/{memberId}")
    @Requires("meeting.write", resource = ResourceTypes.ACTIVE_FIRM)
    fun saveHours(
        principal: Principal,
        @PathVariable memberId: String,
        @Valid @RequestBody body: BookingHoursBody,
    ): ResponseEntity<Void> {
        services.admin.saveHours(records.caller(principal), memberId, mapper.intervals(body.intervals))
        return ResponseEntity.noContent().build()
    }
}

/**
 * The client's side (`/v1/portal/booking`, AF17, behind `firm.booking` and `firm.calendar`): a portal contact with an access on the
 * client lists the free slots of the client's team, books one, and cancels or moves their own bookings until the cancel window
 * closes. The decision is made in the service: a contact without access to the client, and anyone else's booking, is 404.
 */
@RestController
@RequestMapping("/portal/booking")
class PortalBookingController(
    private val services: BookingServices,
    private val records: RecordDtoMapper,
    private val mapper: BookingDtoMapper,
) {
    @GetMapping("/slots")
    @DecidedInService("portal.message", reason = "the contact's access on the client group named in the query is read from portal access")
    fun slots(
        principal: Principal,
        @RequestParam(required = false) clientId: UUID?,
        @RequestParam(required = false) from: String?,
        @RequestParam(required = false) to: String?,
    ): BookingSlotsDto {
        val client = clientId ?: throw ValidationFailedException("clientId", "required")
        return mapper.slots(services.bookings.slots(contact(principal), client, day(from, "from"), day(to, "to")))
    }

    @GetMapping("/meetings")
    @DecidedInService(
        "portal.message",
        reason = "only the caller's own bookings are listed; the client in the query needs the contact's access",
    )
    fun list(
        principal: Principal,
        @RequestParam(required = false) clientId: UUID?,
    ): BookingListDto = BookingListDto(services.bookings.upcoming(contact(principal), clientId).map(mapper::booking))

    @PostMapping("/meetings")
    @DecidedInService("portal.message", reason = "the contact's access on the client group in the body is read from portal access")
    fun book(
        principal: Principal,
        @Valid @RequestBody body: BookingRequestBody,
    ): ResponseEntity<BookingDto> {
        val client = body.clientId ?: throw ValidationFailedException("clientId", "required")
        val made = services.bookings.book(contact(principal), client, body.memberId!!, body.start!!, body.topic)
        return ResponseEntity.status(HttpStatus.CREATED).body(mapper.booking(made))
    }

    @PostMapping("/meetings/{id}/reschedule")
    @DecidedInService("portal.message", reason = "a booking is the contact's own: another person's is 404")
    fun reschedule(
        principal: Principal,
        @PathVariable id: UUID,
        @Valid @RequestBody body: RescheduleBody,
    ): BookingDto = mapper.booking(services.bookings.reschedule(contact(principal), id, body.memberId!!, body.start!!))

    @PostMapping("/meetings/{id}/cancel")
    @DecidedInService("portal.message", reason = "a booking is the contact's own: another person's is 404")
    fun cancel(
        principal: Principal,
        @PathVariable id: UUID,
    ): BookingDto = mapper.booking(services.bookings.cancel(contact(principal), id))

    /** The caller as a portal contact of the active firm; a firm member without that role is as unknown as anyone else. */
    private fun contact(principal: Principal) =
        records.caller(principal).also { if (PortalRights.CONTACT_ROLE !in principal.wsRoles) throw NotFoundException() }

    private fun day(
        text: String?,
        field: String,
    ): LocalDate? =
        try {
            text?.let(LocalDate::parse)
        } catch (_: DateTimeParseException) {
            throw ValidationFailedException(field, "invalid")
        }
}
