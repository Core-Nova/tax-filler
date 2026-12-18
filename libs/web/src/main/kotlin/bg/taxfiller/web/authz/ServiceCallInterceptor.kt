package bg.taxfiller.web.authz

import bg.taxfiller.security.Principal
import bg.taxfiller.security.authz.DecidedInService
import bg.taxfiller.security.authz.Requires
import bg.taxfiller.security.authz.ServiceCall
import bg.taxfiller.security.authz.ServiceCallRefusal
import bg.taxfiller.security.authz.ServiceCalls
import bg.taxfiller.web.BearerAuthFilter
import bg.taxfiller.web.ForbiddenException
import jakarta.servlet.http.HttpServletRequest
import jakarta.servlet.http.HttpServletResponse
import org.slf4j.LoggerFactory
import org.springframework.web.method.HandlerMethod
import org.springframework.web.servlet.HandlerInterceptor

/** The verified caller of a request; null without a token. identity-service (Spring Security) defines its own. */
fun interface CallerSource {
    fun principal(request: HttpServletRequest): Principal?
}

/** The default: the [Principal] that [BearerAuthFilter] verified. */
class BearerCallerSource : CallerSource {
    override fun principal(request: HttpServletRequest): Principal? = request.getAttribute(BearerAuthFilter.PRINCIPAL) as? Principal
}

/**
 * Enforces [ServiceCall] (P06), fail closed: a services-only endpoint needs a client token with this service's audience
 * ([ownAudience]) and the endpoint's scope; a client token on an endpoint that declares neither a service call nor a
 * catalogue permission ([Requires], [DecidedInService]) is refused, so no endpoint trusts a caller for being inside the
 * cluster network. Refusals are 403 with the reason as `code`, logged with the client id and the code only.
 */
class ServiceCallInterceptor(
    private val callers: CallerSource,
    private val ownAudience: String,
) : HandlerInterceptor {
    private val log = LoggerFactory.getLogger(ServiceCallInterceptor::class.java)

    override fun preHandle(
        request: HttpServletRequest,
        response: HttpServletResponse,
        handler: Any,
    ): Boolean {
        val method = handler as? HandlerMethod ?: return true
        val call = method.getMethodAnnotation(ServiceCall::class.java)
        val caller = callers.principal(request)
        if (caller == null) {
            // no bearer token reached here (a public path, or identity-service's sign-in session): never a service
            if (call != null) throw ForbiddenException(ServiceCallRefusal.SERVICE_TOKEN_REQUIRED.code)
            return true
        }
        val declaresPermission =
            method.hasMethodAnnotation(Requires::class.java) || method.hasMethodAnnotation(DecidedInService::class.java)
        val refusal = ServiceCalls.refusal(caller, call, ownAudience, declaresPermission) ?: return true
        log.warn("service call refused client={} code={}", caller.azp, refusal.code)
        throw ForbiddenException(refusal.code)
    }
}
