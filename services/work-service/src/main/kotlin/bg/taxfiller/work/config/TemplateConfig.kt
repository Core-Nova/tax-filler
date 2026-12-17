package bg.taxfiller.work.config

import bg.taxfiller.security.FirmClaims
import bg.taxfiller.security.Principal
import bg.taxfiller.web.BearerAuthFilter
import bg.taxfiller.web.NotFoundException
import bg.taxfiller.work.mapper.TemplateDtoMapper
import bg.taxfiller.work.model.FeatureFlags
import bg.taxfiller.work.repository.JdbcTemplateRepository
import bg.taxfiller.work.repository.TemplateStore
import bg.taxfiller.work.service.ChecklistService
import bg.taxfiller.work.service.FirmTransactions
import bg.taxfiller.work.service.RecordCommandService
import bg.taxfiller.work.service.RecordCore
import bg.taxfiller.work.service.TemplateApplyPorts
import bg.taxfiller.work.service.TemplateApplyService
import bg.taxfiller.work.service.TemplateLibraryService
import bg.taxfiller.work.service.TemplateRenderer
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

/** `firm.templates` off: the templates routes answer 404, as if the service had none. Runs before the access check. */
class TemplatesFlagGate(
    private val flags: FeatureFlags,
) : HandlerInterceptor {
    override fun preHandle(
        request: HttpServletRequest,
        response: HttpServletResponse,
        handler: Any,
    ): Boolean {
        val principal = request.getAttribute(BearerAuthFilter.PRINCIPAL) as? Principal
        val firm = principal?.let { FirmClaims.firmClaim(it) }
        if (!flags.enabled(FeatureFlags.TEMPLATES, firm, principal?.wsRoles.orEmpty())) throw NotFoundException()
        return true
    }
}

/** The templates library (AF38): store, renderer, the two services, the flag gate. */
@Configuration
class TemplateConfig {
    @Bean
    fun templateStore(jdbc: JdbcClient): TemplateStore = JdbcTemplateRepository(jdbc)

    @Bean
    fun templateRenderer(): TemplateRenderer = TemplateRenderer()

    @Bean
    fun templateDtoMapper(): TemplateDtoMapper = TemplateDtoMapper()

    @Bean
    fun templateLibraryService(
        transactions: FirmTransactions,
        templates: TemplateStore,
        renderer: TemplateRenderer,
        json: ObjectMapper,
        clock: Clock,
    ): TemplateLibraryService = TemplateLibraryService(transactions, templates, renderer, json, clock)

    @Bean
    fun templateApplyPorts(
        templates: TemplateStore,
        renderer: TemplateRenderer,
        json: ObjectMapper,
    ): TemplateApplyPorts = TemplateApplyPorts(templates, renderer, json)

    @Bean
    fun templateApplyService(
        core: RecordCore,
        commands: RecordCommandService,
        checklists: ChecklistService,
        ports: TemplateApplyPorts,
    ): TemplateApplyService = TemplateApplyService(core, commands, checklists, ports)

    @Bean
    fun templatesFlagGate(flags: FeatureFlags): WebMvcConfigurer =
        object : WebMvcConfigurer {
            override fun addInterceptors(registry: InterceptorRegistry) {
                registry
                    .addInterceptor(TemplatesFlagGate(flags))
                    .addPathPatterns("/v1/templates/**", "/v1/templates", "/v1/jobs/*/templates/**")
                    .order(Ordered.HIGHEST_PRECEDENCE + 1)
            }
        }
}
