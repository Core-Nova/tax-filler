package bg.taxfiller.web.authz

import bg.taxfiller.security.Principal
import bg.taxfiller.security.authz.AuthorizedRecord
import bg.taxfiller.security.authz.Decision
import bg.taxfiller.security.authz.DenyReason
import bg.taxfiller.security.authz.OwnedResource
import bg.taxfiller.security.authz.Permission
import bg.taxfiller.security.authz.Requires
import bg.taxfiller.security.authz.Resource
import bg.taxfiller.security.authz.ResourceOwnerLoader
import bg.taxfiller.security.authz.ResourceTypes
import bg.taxfiller.security.authz.Subject
import bg.taxfiller.security.authz.Subjects
import bg.taxfiller.web.BearerAuthFilter
import bg.taxfiller.web.UnauthorizedException
import jakarta.servlet.http.HttpServletRequest
import jakarta.servlet.http.HttpServletResponse
import org.springframework.beans.factory.ObjectProvider
import org.springframework.core.MethodParameter
import org.springframework.web.bind.support.WebDataBinderFactory
import org.springframework.web.context.request.NativeWebRequest
import org.springframework.web.context.request.RequestAttributes
import org.springframework.web.method.HandlerMethod
import org.springframework.web.method.support.HandlerMethodArgumentResolver
import org.springframework.web.method.support.ModelAndViewContainer
import org.springframework.web.servlet.HandlerInterceptor
import org.springframework.web.servlet.HandlerMapping

/** Who is asking, as the decision function sees it; null when the request carries no verified token. */
fun interface SubjectResolver {
    fun resolve(request: HttpServletRequest): Subject?
}

/** The default: the [Principal] that [BearerAuthFilter] verified. identity-service, which uses Spring Security, has its own. */
class PrincipalSubjectResolver : SubjectResolver {
    override fun resolve(request: HttpServletRequest): Subject? =
        (request.getAttribute(BearerAuthFilter.PRINCIPAL) as? Principal)?.let(Subjects::of)
}

/** Told about every refusal of a [Requires] check, before the 403 or 404 goes out (for an audit line). */
fun interface AccessDeniedListener {
    fun denied(
        request: HttpServletRequest,
        subject: Subject,
        permissions: List<Permission>,
        reason: DenyReason,
    )
}

/**
 * Enforces [Requires] on controller methods: resolves the permissions and the record, asks the [PermissionGuard] and
 * answers a refusal with the guard's problem (404 for `not_found`, else 403 with the reason as `code`), in the
 * service's usual problem body. Without a guard bean (no PolicyDecider wired) an annotated endpoint fails closed.
 */
class RequiresInterceptor(
    private val guard: ObjectProvider<PermissionGuard>,
    private val subjects: SubjectResolver,
    private val loaders: ObjectProvider<ResourceOwnerLoader>,
    private val listeners: ObjectProvider<AccessDeniedListener>,
) : HandlerInterceptor {
    override fun preHandle(
        request: HttpServletRequest,
        response: HttpServletResponse,
        handler: Any,
    ): Boolean {
        val requires = (handler as? HandlerMethod)?.getMethodAnnotation(Requires::class.java) ?: return true
        val permissions = requires.value.map { Permission.fromKey(it) ?: error("unknown permission '$it' in @Requires") }
        val checker = guard.ifAvailable ?: error("@Requires needs a PolicyDecider bean in the service's configuration")
        val subject = subjects.resolve(request) ?: throw UnauthorizedException()
        val target = target(requires, subject, request)
        val decision =
            if (target == null) {
                val firm = if (requires.resource in LOADERLESS) null else loader(requires.resource).firmOfMissing(subject)
                checker.notFound(subject, permissions, requires.resource, pathVariable(request, requires.idParam) ?: "-", firm)
            } else {
                checker.decide(subject, permissions, target.resource)
            }
        if (decision is Decision.Deny) {
            listeners.orderedStream().forEach { it.denied(request, subject, permissions, decision.reason) }
            throw PermissionGuard.problemFor(decision.reason, notFoundCode(requires.resource))
        }
        target?.record?.let { request.setAttribute(RECORD, it) }
        return true
    }

    private fun target(
        requires: Requires,
        subject: Subject,
        request: HttpServletRequest,
    ): OwnedResource? =
        when (requires.resource) {
            ResourceTypes.PLATFORM -> OwnedResource(Resource(ResourceTypes.PLATFORM, "-", owner = null))
            ResourceTypes.SELF -> OwnedResource(self(subject, pathVariable(request, requires.yearParam)?.toIntOrNull()))
            ResourceTypes.ACTIVE_FIRM -> activeFirm(subject)
            else -> pathVariable(request, requires.idParam)?.let { loader(requires.resource).load(requires.resource, it) }
        }

    private fun self(
        subject: Subject,
        taxYear: Int?,
    ): Resource =
        when (subject) {
            is Subject.Person -> Resource(ResourceTypes.ACCOUNT, subject.sub, owner = subject.sub, taxYear = taxYear)
            is Subject.Service -> Resource(ResourceTypes.ACCOUNT, subject.name, owner = null, taxYear = taxYear)
        }

    /** The caller's active firm as a firm record; null (404) for a caller without one. */
    private fun activeFirm(subject: Subject): OwnedResource? {
        val firm = (subject as? Subject.Person)?.ws ?: return null
        return OwnedResource(Resource(ResourceTypes.FIRM, firm, owner = null, firm = firm))
    }

    private fun notFoundCode(type: String): String =
        if (type in LOADERLESS) {
            DenyReason.NOT_FOUND.code
        } else {
            loader(type).notFoundCode(type)
        }

    private fun loader(type: String): ResourceOwnerLoader =
        loaders.ifUnique ?: error("@Requires on resource '$type' needs exactly one ResourceOwnerLoader bean")

    private fun pathVariable(
        request: HttpServletRequest,
        name: String,
    ): String? {
        if (name.isEmpty()) return null
        val variables = request.getAttribute(HandlerMapping.URI_TEMPLATE_VARIABLES_ATTRIBUTE) as? Map<*, *>
        return variables?.get(name) as? String
    }

    companion object {
        /** Request attribute with the record the loader returned, for [AuthorizedRecord] parameters. */
        const val RECORD = "taxfiller.authorizedRecord"

        private val LOADERLESS = setOf(ResourceTypes.PLATFORM, ResourceTypes.SELF, ResourceTypes.ACTIVE_FIRM)
    }
}

/** Hands the record a [Requires] check loaded to a parameter marked [AuthorizedRecord], so the controller does not read it again. */
class AuthorizedRecordResolver : HandlerMethodArgumentResolver {
    override fun supportsParameter(parameter: MethodParameter): Boolean = parameter.hasParameterAnnotation(AuthorizedRecord::class.java)

    override fun resolveArgument(
        parameter: MethodParameter,
        mavContainer: ModelAndViewContainer?,
        webRequest: NativeWebRequest,
        binderFactory: WebDataBinderFactory?,
    ): Any {
        val record = webRequest.getAttribute(RequiresInterceptor.RECORD, RequestAttributes.SCOPE_REQUEST)
        check(parameter.parameterType.isInstance(record)) {
            "@AuthorizedRecord ${parameter.parameterType.simpleName} needs a @Requires check whose loader returns one"
        }
        return record!!
    }
}
