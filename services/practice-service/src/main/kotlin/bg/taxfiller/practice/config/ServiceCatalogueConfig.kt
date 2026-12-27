package bg.taxfiller.practice.config

import bg.taxfiller.catalogue.ClasspathServiceCatalogues
import bg.taxfiller.catalogue.ServiceCatalogues
import bg.taxfiller.common.CurrencyCalendar
import bg.taxfiller.practice.mapper.ServiceCatalogueMapper
import bg.taxfiller.practice.model.FeatureFlags
import bg.taxfiller.practice.service.FeeTermsRules
import bg.taxfiller.practice.service.RecordCommandService
import bg.taxfiller.practice.service.RecordCore
import bg.taxfiller.practice.service.ServiceCatalogueLibrary
import bg.taxfiller.practice.service.ServiceSuggestionService
import bg.taxfiller.security.FirmClaims
import bg.taxfiller.security.Principal
import bg.taxfiller.web.BearerAuthFilter
import bg.taxfiller.web.NotFoundException
import jakarta.servlet.http.HttpServletRequest
import jakarta.servlet.http.HttpServletResponse
import org.springframework.context.annotation.Bean
import org.springframework.context.annotation.Configuration
import org.springframework.core.Ordered
import org.springframework.web.servlet.HandlerInterceptor
import org.springframework.web.servlet.config.annotation.InterceptorRegistry
import org.springframework.web.servlet.config.annotation.WebMvcConfigurer

/** `firm.service_catalogue` off: the ready-made services and suggestions (TX04) answer 404. */
class ServiceCatalogueFlagGate(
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

/** The ready-made services of the firm's country (TX04, `firm.service_catalogue`), read once from libs/service-catalogue. */
@Configuration
class ServiceCatalogueConfig {
    @Bean
    fun serviceCatalogues(): ServiceCatalogues = ClasspathServiceCatalogues()

    @Bean
    fun serviceCatalogueLibrary(
        core: RecordCore,
        commands: RecordCommandService,
        catalogues: ServiceCatalogues,
        props: PracticeProperties,
    ): ServiceCatalogueLibrary = ServiceCatalogueLibrary(core, commands, catalogues, props.country)

    @Bean
    fun serviceSuggestionService(
        core: RecordCore,
        library: ServiceCatalogueLibrary,
    ): ServiceSuggestionService = ServiceSuggestionService(core, library)

    @Bean
    fun serviceCatalogueMapper(): ServiceCatalogueMapper = ServiceCatalogueMapper()

    @Bean
    fun feeTermsRules(
        flags: FeatureFlags,
        currencies: CurrencyCalendar,
    ): FeeTermsRules = FeeTermsRules(flags, currencies)

    @Bean
    fun serviceCatalogueFlagGate(flags: FeatureFlags): WebMvcConfigurer =
        object : WebMvcConfigurer {
            override fun addInterceptors(registry: InterceptorRegistry) {
                registry
                    .addInterceptor(ServiceCatalogueFlagGate(flags))
                    .addPathPatterns(
                        "/v1/service-catalogue",
                        "/v1/service-catalogue/**",
                        "/v1/services/seed",
                        "/v1/clients/*/service-suggestions",
                    ).order(Ordered.HIGHEST_PRECEDENCE + 1)
            }
        }
}
