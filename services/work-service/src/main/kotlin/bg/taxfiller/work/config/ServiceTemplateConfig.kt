package bg.taxfiller.work.config

import bg.taxfiller.catalogue.ClasspathServiceCatalogues
import bg.taxfiller.catalogue.ServiceCatalogues
import bg.taxfiller.security.FirmClaims
import bg.taxfiller.security.Principal
import bg.taxfiller.web.BearerAuthFilter
import bg.taxfiller.web.NotFoundException
import bg.taxfiller.work.model.DeadlineSource
import bg.taxfiller.work.model.FeatureFlags
import bg.taxfiller.work.repository.RecurringWorkStore
import bg.taxfiller.work.service.ChecklistService
import bg.taxfiller.work.service.JobRequestSender
import bg.taxfiller.work.service.JobStarter
import bg.taxfiller.work.service.JobStarterPorts
import bg.taxfiller.work.service.JobTemplateSeeder
import bg.taxfiller.work.service.RecordCommandService
import bg.taxfiller.work.service.RecordCore
import bg.taxfiller.work.service.SeederPorts
import bg.taxfiller.work.service.TemplateJobMaker
import com.fasterxml.jackson.databind.ObjectMapper
import jakarta.servlet.http.HttpServletRequest
import jakarta.servlet.http.HttpServletResponse
import org.springframework.context.annotation.Bean
import org.springframework.context.annotation.Configuration
import org.springframework.core.Ordered
import org.springframework.web.servlet.HandlerInterceptor
import org.springframework.web.servlet.config.annotation.InterceptorRegistry
import org.springframework.web.servlet.config.annotation.WebMvcConfigurer

/** `firm.service_catalogue` off: seeding and starting job templates and sending a job's document list answer 404. */
class ServiceTemplateFlagGate(
    private val flags: FeatureFlags,
) : HandlerInterceptor {
    override fun preHandle(
        request: HttpServletRequest,
        response: HttpServletResponse,
        handler: Any,
    ): Boolean {
        val principal = request.getAttribute(BearerAuthFilter.PRINCIPAL) as? Principal
        val firm = principal?.let { FirmClaims.firmClaim(it) }
        if (!flags.enabled(FeatureFlags.SERVICE_CATALOGUE, firm, principal?.wsRoles.orEmpty())) throw NotFoundException()
        return true
    }
}

/** Job templates from the ready-made services of the firm's country (TX04, `firm.service_catalogue`). */
@Configuration
class ServiceTemplateConfig {
    @Bean
    fun serviceCatalogues(): ServiceCatalogues = ClasspathServiceCatalogues()

    @Bean
    fun templateJobMaker(
        commands: RecordCommandService,
        checklists: ChecklistService,
        json: ObjectMapper,
    ): TemplateJobMaker = TemplateJobMaker(commands, checklists, json)

    @Bean
    fun seederPorts(
        catalogues: ServiceCatalogues,
        props: WorkProperties,
        templates: RecurringWorkStore,
        source: DeadlineSource,
        json: ObjectMapper,
    ): SeederPorts = SeederPorts(catalogues, props.country, templates, source, json)

    @Bean
    fun jobTemplateSeeder(
        core: RecordCore,
        commands: RecordCommandService,
        ports: SeederPorts,
    ): JobTemplateSeeder = JobTemplateSeeder(core, commands, ports)

    @Bean
    fun jobRequestSender(
        core: RecordCore,
        commands: RecordCommandService,
        json: ObjectMapper,
    ): JobRequestSender = JobRequestSender(core, commands, json)

    @Bean
    fun jobStarter(
        core: RecordCore,
        source: DeadlineSource,
        maker: TemplateJobMaker,
        requests: JobRequestSender,
        json: ObjectMapper,
    ): JobStarter = JobStarter(core, JobStarterPorts(source, maker, requests, json))

    @Bean
    fun serviceTemplateFlagGate(flags: FeatureFlags): WebMvcConfigurer =
        object : WebMvcConfigurer {
            override fun addInterceptors(registry: InterceptorRegistry) {
                registry
                    .addInterceptor(ServiceTemplateFlagGate(flags))
                    .addPathPatterns("/v1/job-templates/seed", "/v1/job-templates/*/start", "/v1/jobs/*/document-request")
                    .order(Ordered.HIGHEST_PRECEDENCE + 2)
            }
        }
}
