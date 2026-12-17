package bg.taxfiller.filing.event

import bg.taxfiller.filing.model.ActorRole
import bg.taxfiller.security.Principal
import bg.taxfiller.web.BearerAuthFilter
import org.springframework.web.context.request.RequestAttributes
import org.springframework.web.context.request.RequestContextHolder

/** In what capacity the caller of the current change acts (PV19), so the history can say so without a name. */
fun interface ActorRoleSource {
    fun current(): ActorRole
}

/**
 * Reads the verified principal of the current HTTP request (set by `BearerAuthFilter`); outside a request (a consumer,
 * a scheduled job) the role is [ActorRole.SYSTEM].
 */
class RequestActorRoleSource : ActorRoleSource {
    override fun current(): ActorRole {
        val attributes = RequestContextHolder.getRequestAttributes()
        val principal = attributes?.getAttribute(BearerAuthFilter.PRINCIPAL, RequestAttributes.SCOPE_REQUEST) as? Principal
        return ActorRole.of(principal)
    }
}
