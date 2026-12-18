package bg.taxfiller.work.config

import bg.taxfiller.common.CurrencyCalendar
import bg.taxfiller.security.FirmClaims
import bg.taxfiller.security.Principal
import bg.taxfiller.web.BearerAuthFilter
import bg.taxfiller.web.NotFoundException
import bg.taxfiller.work.model.FeatureFlags
import bg.taxfiller.work.repository.JdbcRateStore
import bg.taxfiller.work.repository.JdbcTimeValueStore
import bg.taxfiller.work.repository.JdbcTimerStore
import bg.taxfiller.work.repository.MemberCalendar
import bg.taxfiller.work.repository.RateStore
import bg.taxfiller.work.repository.TimeValueStore
import bg.taxfiller.work.repository.TimerStore
import bg.taxfiller.work.service.BudgetAlerts
import bg.taxfiller.work.service.ClientReferences
import bg.taxfiller.work.service.FirmPermissions
import bg.taxfiller.work.service.FirmTransactions
import bg.taxfiller.work.service.RecordCommandService
import bg.taxfiller.work.service.RecordCore
import bg.taxfiller.work.service.RecordStore
import bg.taxfiller.work.service.TimeEntryHooks
import bg.taxfiller.work.service.TimeSettingsPorts
import bg.taxfiller.work.service.TimeSettingsService
import bg.taxfiller.work.service.TimeValueRecorder
import bg.taxfiller.work.service.TimeValueService
import bg.taxfiller.work.service.TimeValueStores
import bg.taxfiller.work.service.TimerPorts
import bg.taxfiller.work.service.TimerService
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
import java.time.Clock

/** `firm.time_tracking` off: the timer, time settings and time value routes answer 404, as if the service had none. Runs before the access check. */
class TimeTrackingFlagGate(
    private val flags: FeatureFlags,
) : HandlerInterceptor {
    override fun preHandle(
        request: HttpServletRequest,
        response: HttpServletResponse,
        handler: Any,
    ): Boolean {
        val principal = request.getAttribute(BearerAuthFilter.PRINCIPAL) as? Principal
        val firm = principal?.let { FirmClaims.firmClaim(it) }
        if (!flags.enabled(FeatureFlags.TIME_TRACKING, firm, principal?.wsRoles.orEmpty())) throw NotFoundException()
        return true
    }
}

/** Time tracking (AF24, flag `firm.time_tracking`): timers, rounding, rates, the value of time and the flag gate. */
@Configuration
class TimeTrackingConfig {
    @Bean
    fun timerStore(jdbc: JdbcClient): TimerStore = JdbcTimerStore(jdbc)

    @Bean
    fun rateStore(jdbc: JdbcClient): RateStore = JdbcRateStore(jdbc)

    @Bean
    fun timeValueStore(jdbc: JdbcClient): TimeValueStore = JdbcTimeValueStore(jdbc)

    @Bean
    fun timeEntryHooks(
        stores: TimeValueStores,
        flags: FeatureFlags,
        currencies: CurrencyCalendar,
        clock: Clock,
        alerts: BudgetAlerts,
    ): TimeEntryHooks = TimeValueRecorder(stores, flags, currencies, clock, alerts)

    @Bean
    fun timeValueStores(
        store: RecordStore,
        rates: RateStore,
        values: TimeValueStore,
    ): TimeValueStores = TimeValueStores(store, rates, values)

    @Bean
    fun timerPorts(
        timers: TimerStore,
        rates: RateStore,
        hooks: TimeEntryHooks,
        store: RecordStore,
        clients: ClientReferences,
    ): TimerPorts = TimerPorts(timers, rates, hooks, store, clients)

    @Bean
    fun timerService(
        core: RecordCore,
        commands: RecordCommandService,
        ports: TimerPorts,
        json: ObjectMapper,
        clock: Clock,
    ): TimerService = TimerService(core, commands, ports, json, clock)

    @Bean
    fun timeSettingsService(
        transactions: FirmTransactions,
        rates: RateStore,
        calendar: MemberCalendar,
        permissions: FirmPermissions,
        clock: Clock,
    ): TimeSettingsService = TimeSettingsService(transactions, TimeSettingsPorts(rates, calendar, permissions), clock)

    @Bean
    fun timeValueService(
        transactions: FirmTransactions,
        values: TimeValueStore,
        permissions: FirmPermissions,
    ): TimeValueService = TimeValueService(transactions, values, permissions)

    @Bean
    fun timeTrackingFlagGate(flags: FeatureFlags): WebMvcConfigurer =
        object : WebMvcConfigurer {
            override fun addInterceptors(registry: InterceptorRegistry) {
                registry
                    .addInterceptor(TimeTrackingFlagGate(flags))
                    .addPathPatterns("/v1/timer", "/v1/timer/**", "/v1/time-settings", "/v1/time-settings/**", "/v1/time-values")
                    .order(Ordered.HIGHEST_PRECEDENCE + 1)
            }
        }
}
