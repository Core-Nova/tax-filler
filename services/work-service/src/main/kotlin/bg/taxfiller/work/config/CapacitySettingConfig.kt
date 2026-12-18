package bg.taxfiller.work.config

import bg.taxfiller.security.FirmClaims
import bg.taxfiller.security.Principal
import bg.taxfiller.web.BearerAuthFilter
import bg.taxfiller.web.NotFoundException
import bg.taxfiller.web.authz.PermissionGuard
import bg.taxfiller.work.event.WorkEventRecorder
import bg.taxfiller.work.model.FeatureFlags
import bg.taxfiller.work.repository.BudgetAlertStore
import bg.taxfiller.work.repository.CapacitySettingStore
import bg.taxfiller.work.repository.JdbcBudgetAlertStore
import bg.taxfiller.work.repository.JdbcCapacitySettingStore
import bg.taxfiller.work.repository.MemberCalendar
import bg.taxfiller.work.service.BudgetAlerts
import bg.taxfiller.work.service.CapacityService
import bg.taxfiller.work.service.CapacitySettingService
import bg.taxfiller.work.service.CapacityStores
import bg.taxfiller.work.service.FirmTransactions
import bg.taxfiller.work.service.PlannerPorts
import bg.taxfiller.work.service.RecordCommandService
import bg.taxfiller.work.service.RecordCore
import bg.taxfiller.work.service.WeekPlanService
import com.fasterxml.jackson.databind.ObjectMapper
import jakarta.servlet.http.HttpServletRequest
import jakarta.servlet.http.HttpServletResponse
import org.springframework.context.annotation.Bean
import org.springframework.context.annotation.Configuration
import org.springframework.core.Ordered
import org.springframework.jdbc.core.simple.JdbcClient
import org.springframework.web.servlet.HandlerInterceptor
import org.springframework.web.servlet.config.annotation.InterceptorRegistry
import org.springframework.web.servlet.config.annotation.WebMvcConfigurer
import java.math.BigDecimal
import java.time.Clock

/** `firm.reports` off: the capacity settings and planner routes answer 404, as if the service had none. Runs before the access check. */
class CapacitySettingsFlagGate(
    private val flags: FeatureFlags,
) : HandlerInterceptor {
    override fun preHandle(
        request: HttpServletRequest,
        response: HttpServletResponse,
        handler: Any,
    ): Boolean {
        val principal = request.getAttribute(BearerAuthFilter.PRINCIPAL) as? Principal
        val firm = principal?.let { FirmClaims.firmClaim(it) }
        if (!flags.enabled(FeatureFlags.REPORTS, firm, principal?.wsRoles.orEmpty())) throw NotFoundException()
        return true
    }
}

/** Weekly capacity settings and budget alerts (AF36, flag `firm.reports`): the stores, the service, the alerts and the flag gate. */
@Configuration
class CapacitySettingConfig {
    @Bean
    fun capacitySettingStore(jdbc: JdbcClient): CapacitySettingStore = JdbcCapacitySettingStore(jdbc)

    @Bean
    fun budgetAlertStore(jdbc: JdbcClient): BudgetAlertStore = JdbcBudgetAlertStore(jdbc)

    @Bean
    fun budgetAlerts(
        sent: BudgetAlertStore,
        events: WorkEventRecorder,
        flags: FeatureFlags,
        props: WorkProperties,
        clock: Clock,
    ): BudgetAlerts = BudgetAlerts(sent, events, flags, props.budget.alertPercents.sorted(), clock)

    @Bean
    fun capacityStores(
        settings: CapacitySettingStore,
        calendar: MemberCalendar,
    ): CapacityStores = CapacityStores(settings, calendar)

    @Bean
    fun capacitySettingService(
        transactions: FirmTransactions,
        stores: CapacityStores,
        events: WorkEventRecorder,
        clock: Clock,
        props: WorkProperties,
    ): CapacitySettingService =
        CapacitySettingService(transactions, stores, events, clock, props.capacity.hoursPerDay * BigDecimal.valueOf(WORKING_DAYS))

    @Bean
    fun plannerPorts(
        members: MemberCalendar,
        guard: PermissionGuard,
        json: ObjectMapper,
    ): PlannerPorts = PlannerPorts(members, guard, json)

    @Bean
    fun weekPlanService(
        capacity: CapacityService,
        core: RecordCore,
        commands: RecordCommandService,
        ports: PlannerPorts,
    ): WeekPlanService = WeekPlanService(capacity, core, commands, ports)

    @Bean
    fun capacitySettingsFlagGate(flags: FeatureFlags): WebMvcConfigurer =
        object : WebMvcConfigurer {
            override fun addInterceptors(registry: InterceptorRegistry) {
                registry
                    .addInterceptor(CapacitySettingsFlagGate(flags))
                    .addPathPatterns("/v1/capacity/settings", "/v1/capacity/settings/**", "/v1/planner/**")
                    .order(Ordered.HIGHEST_PRECEDENCE + 1)
            }
        }

    private companion object {
        const val WORKING_DAYS = 5L
    }
}
