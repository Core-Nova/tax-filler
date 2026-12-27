package bg.taxfiller.work.config

import bg.taxfiller.catalogue.ClasspathRegistrationCatalogues
import bg.taxfiller.security.FirmClaims
import bg.taxfiller.security.Principal
import bg.taxfiller.web.BearerAuthFilter
import bg.taxfiller.web.NotFoundException
import bg.taxfiller.work.mapper.RegistrationTypeMapper
import bg.taxfiller.work.model.FeatureFlags
import bg.taxfiller.work.service.ClientReferences
import bg.taxfiller.work.service.DeadlineRules
import bg.taxfiller.work.service.RecordCommandService
import bg.taxfiller.work.service.RecordCore
import bg.taxfiller.work.service.RecordRules
import bg.taxfiller.work.service.RecordTransitionService
import bg.taxfiller.work.service.RegistrationDeadlineSync
import bg.taxfiller.work.service.RegistrationDeadlines
import bg.taxfiller.work.service.RegistrationFollowUps
import bg.taxfiller.work.service.RegistrationRules
import bg.taxfiller.work.service.RegistrationTypes
import com.fasterxml.jackson.databind.ObjectMapper
import jakarta.servlet.http.HttpServletRequest
import jakarta.servlet.http.HttpServletResponse
import org.springframework.context.annotation.Bean
import org.springframework.context.annotation.Configuration
import org.springframework.context.annotation.Lazy
import org.springframework.core.Ordered
import org.springframework.web.servlet.HandlerInterceptor
import org.springframework.web.servlet.config.annotation.InterceptorRegistry
import org.springframework.web.servlet.config.annotation.WebMvcConfigurer
import java.time.Clock

/** `firm.registrations` off: the registration routes answer 404. Runs before the access check. */
class RegistrationFlagGate(
    private val flags: FeatureFlags,
) : HandlerInterceptor {
    override fun preHandle(
        request: HttpServletRequest,
        response: HttpServletResponse,
        handler: Any,
    ): Boolean {
        val principal = request.getAttribute(BearerAuthFilter.PRINCIPAL) as? Principal
        val firm = principal?.let { FirmClaims.firmClaim(it) }
        if (!flags.enabled(FeatureFlags.REGISTRATIONS, firm, principal?.wsRoles.orEmpty())) throw NotFoundException()
        return true
    }
}

/** Registrations and certificates (TX14, flag `firm.registrations`): the country's kinds, the rules, their deadlines and follow-ups. */
@Configuration
class RegistrationConfig {
    @Bean
    fun registrationTypes(props: WorkProperties): RegistrationTypes = RegistrationTypes(ClasspathRegistrationCatalogues(), props.country)

    @Bean
    fun registrationTypeMapper(): RegistrationTypeMapper = RegistrationTypeMapper()

    /** The rules are part of [RecordCore], which the deadlines need: hence the lazy reference. */
    @Bean
    fun registrationRules(
        clients: ClientReferences,
        types: RegistrationTypes,
        @Lazy deadlines: RegistrationDeadlines,
        clock: Clock,
    ): RecordRules = RegistrationRules(clients, types, deadlines, clock)

    @Bean
    fun registrationDeadlines(
        core: RecordCore,
        commands: RecordCommandService,
        transitions: RecordTransitionService,
        rules: DeadlineRules,
        types: RegistrationTypes,
    ): RegistrationDeadlines = RegistrationDeadlineSync(core, commands, transitions, rules, types)

    @Bean
    fun registrationFollowUps(
        core: RecordCore,
        commands: RecordCommandService,
        types: RegistrationTypes,
        json: ObjectMapper,
    ): RegistrationFollowUps = RegistrationFollowUps(core, commands, types, json)

    @Bean
    fun registrationFlagGate(flags: FeatureFlags): WebMvcConfigurer =
        object : WebMvcConfigurer {
            override fun addInterceptors(registry: InterceptorRegistry) {
                registry
                    .addInterceptor(RegistrationFlagGate(flags))
                    .addPathPatterns("/v1/registrations", "/v1/registrations/**", "/v1/registration-types")
                    .order(Ordered.HIGHEST_PRECEDENCE + 1)
            }
        }
}
