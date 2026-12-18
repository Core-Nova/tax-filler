package bg.taxfiller.identity.config

import bg.taxfiller.identity.service.AdminAudit
import bg.taxfiller.security.TokenClaims
import bg.taxfiller.security.authz.CataloguePolicyDecider
import bg.taxfiller.security.authz.PolicyDecider
import bg.taxfiller.security.authz.Subject
import bg.taxfiller.security.authz.Subjects
import bg.taxfiller.web.authz.AccessDeniedListener
import bg.taxfiller.web.authz.CallerSource
import bg.taxfiller.web.authz.SubjectResolver
import org.springframework.context.annotation.Bean
import org.springframework.context.annotation.Configuration
import org.springframework.security.core.context.SecurityContextHolder
import org.springframework.security.oauth2.server.resource.authentication.JwtAuthenticationToken
import org.springframework.web.servlet.HandlerMapping
import java.util.UUID

/**
 * The shared decision function for `@Requires` (PV06). identity-service authenticates with Spring Security, so the
 * caller comes from the resource server's `Jwt`, read with the same [TokenClaims] every service uses.
 */
@Configuration
class AuthzConfig {
    @Bean
    fun policyDecider(): PolicyDecider = CataloguePolicyDecider()

    @Bean
    fun jwtSubjectResolver(): SubjectResolver =
        SubjectResolver {
            (SecurityContextHolder.getContext().authentication as? JwtAuthenticationToken)
                ?.let { Subjects.of(TokenClaims.principal(it.token.claims)) }
        }

    /** The caller for `@ServiceCall` (P06), from the same `Jwt`. */
    @Bean
    fun jwtCallerSource(): CallerSource =
        CallerSource {
            (SecurityContextHolder.getContext().authentication as? JwtAuthenticationToken)?.let { TokenClaims.principal(it.token.claims) }
        }

    /**
     * Keeps the rule "every admin call, allowed or refused, writes one `audit.admin` line" for calls the decision
     * function refuses before the service runs: the action is the permission key, the target the path `id`.
     */
    @Bean
    fun adminDenialAudit(audit: AdminAudit): AccessDeniedListener =
        AccessDeniedListener { request, subject, permissions, reason ->
            val variables = request.getAttribute(HandlerMapping.URI_TEMPLATE_VARIABLES_ATTRIBUTE) as? Map<*, *>
            val target = (variables?.get("id") as? String)?.let { runCatching { UUID.fromString(it) }.getOrNull() }
            audit.refused(actorOf(subject), permissions.joinToString(",") { it.key }, target, reason.code)
        }

    private fun actorOf(subject: Subject): String =
        when (subject) {
            is Subject.Person -> subject.actor ?: subject.sub
            is Subject.Service -> subject.name
        }
}
