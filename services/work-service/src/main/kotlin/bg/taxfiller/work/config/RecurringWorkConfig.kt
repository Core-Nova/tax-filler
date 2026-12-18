package bg.taxfiller.work.config

import bg.taxfiller.security.FirmClaims
import bg.taxfiller.security.Principal
import bg.taxfiller.web.BearerAuthFilter
import bg.taxfiller.web.NotFoundException
import bg.taxfiller.work.model.DeadlineSource
import bg.taxfiller.work.model.FeatureFlags
import bg.taxfiller.work.repository.JdbcRecurringWorkStore
import bg.taxfiller.work.repository.RecurringWorkStore
import bg.taxfiller.work.service.ChecklistService
import bg.taxfiller.work.service.JobTemplateRules
import bg.taxfiller.work.service.RecordCommandService
import bg.taxfiller.work.service.RecordCore
import bg.taxfiller.work.service.RecordRules
import bg.taxfiller.work.service.RecurringJobGenerator
import bg.taxfiller.work.service.RecurringPorts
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

/** `firm.recurring_work` off: the job-template routes answer 404, as if the service had none. Runs before the access check. */
class RecurringWorkFlagGate(
    private val flags: FeatureFlags,
) : HandlerInterceptor {
    override fun preHandle(
        request: HttpServletRequest,
        response: HttpServletResponse,
        handler: Any,
    ): Boolean {
        val principal = request.getAttribute(BearerAuthFilter.PRINCIPAL) as? Principal
        val firm = principal?.let { FirmClaims.firmClaim(it) }
        if (!flags.enabled(FeatureFlags.RECURRING_WORK, firm, principal?.wsRoles.orEmpty())) throw NotFoundException()
        return true
    }
}

/** Recurring work (AF08): the job template rules, the store, the generator and the flag gate. */
@Configuration
class RecurringWorkConfig {
    @Bean
    fun jobTemplateRules(): RecordRules = JobTemplateRules()

    @Bean
    fun recurringWorkStore(jdbc: JdbcClient): RecurringWorkStore = JdbcRecurringWorkStore(jdbc)

    @Bean
    fun recurringPorts(
        store: RecurringWorkStore,
        source: DeadlineSource,
        json: ObjectMapper,
    ): RecurringPorts = RecurringPorts(store, source, json)

    @Bean
    fun recurringJobGenerator(
        core: RecordCore,
        commands: RecordCommandService,
        checklists: ChecklistService,
        ports: RecurringPorts,
    ): RecurringJobGenerator = RecurringJobGenerator(core, commands, checklists, ports)

    @Bean
    fun recurringWorkFlagGate(flags: FeatureFlags): WebMvcConfigurer =
        object : WebMvcConfigurer {
            override fun addInterceptors(registry: InterceptorRegistry) {
                registry
                    .addInterceptor(RecurringWorkFlagGate(flags))
                    .addPathPatterns("/v1/job-templates", "/v1/job-templates/**")
                    .order(Ordered.HIGHEST_PRECEDENCE + 1)
            }
        }
}
