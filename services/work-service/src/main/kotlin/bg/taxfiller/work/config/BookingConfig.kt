package bg.taxfiller.work.config

import bg.taxfiller.security.FirmClaims
import bg.taxfiller.security.Principal
import bg.taxfiller.web.BearerAuthFilter
import bg.taxfiller.web.NotFoundException
import bg.taxfiller.work.controller.BookingServices
import bg.taxfiller.work.mapper.BookingDtoMapper
import bg.taxfiller.work.model.FeatureFlags
import bg.taxfiller.work.repository.BookingStore
import bg.taxfiller.work.repository.CalendarStore
import bg.taxfiller.work.repository.JdbcBookingStore
import bg.taxfiller.work.repository.MemberCalendar
import bg.taxfiller.work.service.BookingAdminService
import bg.taxfiller.work.service.BookingParts
import bg.taxfiller.work.service.BookingService
import bg.taxfiller.work.service.FirmTransactions
import bg.taxfiller.work.service.MeetingInvites
import jakarta.servlet.http.HttpServletRequest
import jakarta.servlet.http.HttpServletResponse
import org.springframework.context.annotation.Bean
import org.springframework.context.annotation.Configuration
import org.springframework.core.Ordered
import org.springframework.jdbc.core.simple.JdbcClient
import org.springframework.web.servlet.HandlerInterceptor
import org.springframework.web.servlet.config.annotation.InterceptorRegistry
import org.springframework.web.servlet.config.annotation.WebMvcConfigurer
import java.time.Clock

/** `firm.booking` or `firm.calendar` off: the booking routes answer 404, as if the service had none. Runs before the access check. */
class BookingFlagGate(
    private val flags: FeatureFlags,
) : HandlerInterceptor {
    override fun preHandle(
        request: HttpServletRequest,
        response: HttpServletResponse,
        handler: Any,
    ): Boolean {
        val principal = request.getAttribute(BearerAuthFilter.PRINCIPAL) as? Principal
        val firm = principal?.let { FirmClaims.firmClaim(it) }
        val roles = principal?.wsRoles.orEmpty()
        if (!flags.enabled(FeatureFlags.BOOKING, firm, roles) ||
            !flags.enabled(FeatureFlags.CALENDAR, firm, roles)
        ) {
            throw NotFoundException()
        }
        return true
    }
}

/** The client booking link (AF17, flag `firm.booking`): slots from hours and the calendar, bookings as calendar meetings. */
@Configuration
class BookingConfig {
    @Bean
    fun bookingStore(jdbc: JdbcClient): BookingStore = JdbcBookingStore(jdbc)

    @Bean
    fun bookingParts(
        store: BookingStore,
        calendar: CalendarStore,
        members: MemberCalendar,
        invites: MeetingInvites,
    ): BookingParts = BookingParts(store, calendar, members, invites)

    @Bean
    fun bookingService(
        transactions: FirmTransactions,
        parts: BookingParts,
        clock: Clock,
    ): BookingService = BookingService(transactions, parts, clock)

    @Bean
    fun bookingAdminService(
        transactions: FirmTransactions,
        store: BookingStore,
        members: MemberCalendar,
        clock: Clock,
    ): BookingAdminService = BookingAdminService(transactions, store, members, clock)

    @Bean
    fun bookingServices(
        bookings: BookingService,
        admin: BookingAdminService,
    ): BookingServices = BookingServices(bookings, admin)

    @Bean
    fun bookingDtoMapper(): BookingDtoMapper = BookingDtoMapper()

    @Bean
    fun bookingFlagGate(flags: FeatureFlags): WebMvcConfigurer =
        object : WebMvcConfigurer {
            override fun addInterceptors(registry: InterceptorRegistry) {
                registry
                    .addInterceptor(BookingFlagGate(flags))
                    .addPathPatterns("/v1/booking", "/v1/booking/**", "/v1/portal/booking", "/v1/portal/booking/**")
                    .order(Ordered.HIGHEST_PRECEDENCE + 1)
            }
        }
}
