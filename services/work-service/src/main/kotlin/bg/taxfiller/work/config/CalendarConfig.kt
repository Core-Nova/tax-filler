package bg.taxfiller.work.config

import bg.taxfiller.messaging.OutboxStore
import bg.taxfiller.security.FirmClaims
import bg.taxfiller.security.Principal
import bg.taxfiller.web.BearerAuthFilter
import bg.taxfiller.web.NotFoundException
import bg.taxfiller.work.controller.CalendarServices
import bg.taxfiller.work.event.MeetingReminderScheduler
import bg.taxfiller.work.mapper.CalendarDtoMapper
import bg.taxfiller.work.model.FeatureFlags
import bg.taxfiller.work.repository.CalendarStore
import bg.taxfiller.work.repository.JdbcCalendarStore
import bg.taxfiller.work.repository.MemberCalendar
import bg.taxfiller.work.repository.PortalDirectory
import bg.taxfiller.work.service.AttendeeDirectory
import bg.taxfiller.work.service.CalendarLinks
import bg.taxfiller.work.service.CalendarMeetingService
import bg.taxfiller.work.service.CalendarParts
import bg.taxfiller.work.service.CalendarReaders
import bg.taxfiller.work.service.CalendarViewService
import bg.taxfiller.work.service.ClientReferences
import bg.taxfiller.work.service.FirmTransactions
import bg.taxfiller.work.service.MeetingInvites
import bg.taxfiller.work.service.MeetingReminderService
import bg.taxfiller.work.service.RecordQueryService
import bg.taxfiller.work.service.RsvpKeys
import bg.taxfiller.work.service.RsvpService
import bg.taxfiller.work.service.RsvpTokens
import com.fasterxml.jackson.databind.ObjectMapper
import jakarta.servlet.http.HttpServletRequest
import jakarta.servlet.http.HttpServletResponse
import org.springframework.beans.factory.annotation.Value
import org.springframework.boot.autoconfigure.condition.ConditionalOnProperty
import org.springframework.context.annotation.Bean
import org.springframework.context.annotation.Configuration
import org.springframework.core.Ordered
import org.springframework.jdbc.core.simple.JdbcClient
import org.springframework.scheduling.annotation.EnableScheduling
import org.springframework.web.servlet.HandlerInterceptor
import org.springframework.web.servlet.config.annotation.InterceptorRegistry
import org.springframework.web.servlet.config.annotation.WebMvcConfigurer
import java.time.Clock
import java.util.UUID

/** `firm.calendar` off: the calendar routes answer 404, as if the service had none. Runs before the access check. */
class CalendarFlagGate(
    private val flags: FeatureFlags,
) : HandlerInterceptor {
    override fun preHandle(
        request: HttpServletRequest,
        response: HttpServletResponse,
        handler: Any,
    ): Boolean {
        val principal = request.getAttribute(BearerAuthFilter.PRINCIPAL) as? Principal
        val firm = principal?.let { FirmClaims.firmClaim(it) }
        if (!flags.enabled(FeatureFlags.CALENDAR, firm, principal?.wsRoles.orEmpty())) throw NotFoundException()
        return true
    }
}

/** Who may be invited, from what this service knows: `member_status` and the portal access of practice-service. */
class ProjectedAttendeeDirectory(
    private val members: MemberCalendar,
    private val portal: PortalDirectory,
) : AttendeeDirectory {
    override fun activeMembers(firmId: UUID): Set<String> = members.activeMembers(firmId).toSet()

    override fun contacts(
        firmId: UUID,
        clientId: UUID,
    ): Set<String> = PORTAL_RIGHTS.flatMap { portal.contacts(firmId, clientId, it) }.toSet()

    private companion object {
        val PORTAL_RIGHTS = listOf("sign", "pay", "upload", "approve")
    }
}

/**
 * The firm calendar (AF16, flag `firm.calendar`): meetings with attendees, `.ics` invitations through notification-service,
 * one-click answer links, reminders, and the merged view of meetings, deadlines and absences. Settings:
 * `taxfiller.work.calendar.rsvp-keys` (`id:secret,...`, the first signs, all verify; no key: invitations carry no answer
 * links), `taxfiller.work.calendar.web-base` (the web app in mail links).
 */
@Configuration
class CalendarConfig {
    @Bean
    fun calendarStore(jdbc: JdbcClient): CalendarStore = JdbcCalendarStore(jdbc)

    @Bean
    fun rsvpTokens(
        @Value("\${taxfiller.work.calendar.rsvp-keys:}") keys: String,
        json: ObjectMapper,
        clock: Clock,
    ): RsvpTokens = RsvpTokens(RsvpKeys.parse(keys), json, clock)

    @Bean
    fun calendarLinks(
        @Value("\${taxfiller.work.calendar.web-base:http://localhost:8082}") base: String,
    ): CalendarLinks = CalendarLinks(base.trimEnd('/'))

    @Bean
    fun meetingInvites(
        outbox: OutboxStore,
        tokens: RsvpTokens,
        links: CalendarLinks,
        json: ObjectMapper,
        clock: Clock,
    ): MeetingInvites = MeetingInvites(outbox, tokens, links, json, clock)

    @Bean
    fun attendeeDirectory(
        members: MemberCalendar,
        portal: PortalDirectory,
    ): AttendeeDirectory = ProjectedAttendeeDirectory(members, portal)

    @Bean
    fun calendarParts(
        clients: ClientReferences,
        directory: AttendeeDirectory,
        invites: MeetingInvites,
    ): CalendarParts = CalendarParts(clients, directory, invites)

    @Bean
    fun calendarMeetingService(
        transactions: FirmTransactions,
        store: CalendarStore,
        parts: CalendarParts,
        clock: Clock,
    ): CalendarMeetingService = CalendarMeetingService(transactions, store, parts, clock)

    @Bean
    fun calendarViewService(
        transactions: FirmTransactions,
        store: CalendarStore,
        queries: RecordQueryService,
        members: MemberCalendar,
    ): CalendarViewService = CalendarViewService(transactions, store, CalendarReaders(queries, members))

    @Bean
    fun rsvpService(
        transactions: FirmTransactions,
        store: CalendarStore,
        tokens: RsvpTokens,
        flags: FeatureFlags,
        clock: Clock,
    ): RsvpService = RsvpService(transactions, store, tokens, flags, clock)

    @Bean
    fun meetingReminderService(
        transactions: FirmTransactions,
        store: CalendarStore,
        invites: MeetingInvites,
        flags: FeatureFlags,
        clock: Clock,
    ): MeetingReminderService = MeetingReminderService(transactions, store, invites, flags, clock)

    @Bean
    fun calendarServices(
        meetings: CalendarMeetingService,
        view: CalendarViewService,
        rsvp: RsvpService,
    ): CalendarServices = CalendarServices(meetings, view, rsvp)

    @Bean
    fun calendarDtoMapper(): CalendarDtoMapper = CalendarDtoMapper()

    /** The calendar routes behind `firm.calendar`, except the answer link (no session: the service checks the flag of the token's firm). */
    @Bean
    fun calendarFlagGate(flags: FeatureFlags): WebMvcConfigurer =
        object : WebMvcConfigurer {
            override fun addInterceptors(registry: InterceptorRegistry) {
                registry
                    .addInterceptor(CalendarFlagGate(flags))
                    .addPathPatterns("/v1/calendar", "/v1/calendar/**")
                    .excludePathPatterns("/v1/calendar/rsvp")
                    .order(Ordered.HIGHEST_PRECEDENCE + 1)
            }
        }
}

@Configuration
@EnableScheduling
@ConditionalOnProperty(prefix = "taxfiller.work.automations", name = ["sweep-enabled"], havingValue = "true", matchIfMissing = true)
class CalendarSchedulingConfig {
    @Bean
    fun meetingReminderScheduler(reminders: MeetingReminderService): MeetingReminderScheduler = MeetingReminderScheduler(reminders)
}
