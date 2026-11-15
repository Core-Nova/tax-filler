package bg.taxfiller.web

import bg.taxfiller.security.InvalidTokenException
import bg.taxfiller.security.Principal
import bg.taxfiller.security.TokenVerifier
import com.fasterxml.jackson.databind.ObjectMapper
import jakarta.servlet.FilterChain
import jakarta.servlet.http.HttpServletRequest
import jakarta.servlet.http.HttpServletResponse
import org.slf4j.MDC
import org.springframework.core.MethodParameter
import org.springframework.http.MediaType
import org.springframework.util.AntPathMatcher
import org.springframework.web.bind.support.WebDataBinderFactory
import org.springframework.web.context.request.NativeWebRequest
import org.springframework.web.filter.OncePerRequestFilter
import org.springframework.web.method.support.HandlerMethodArgumentResolver
import org.springframework.web.method.support.ModelAndViewContainer
import java.util.UUID

/** Gives every request an id, puts it in the log context and echoes it in the response. */
class RequestIdFilter : OncePerRequestFilter() {
    override fun doFilterInternal(
        request: HttpServletRequest,
        response: HttpServletResponse,
        chain: FilterChain,
    ) {
        val incoming = request.getHeader(HEADER)
        // accept a caller-supplied id only if it is harmless to log
        val id = if (incoming != null && SAFE.matches(incoming)) incoming else UUID.randomUUID().toString()
        request.setAttribute(ATTRIBUTE, id)
        response.setHeader(HEADER, id)
        MDC.put("requestId", id)
        try {
            chain.doFilter(request, response)
        } finally {
            MDC.remove("requestId")
        }
    }

    companion object {
        const val HEADER = "X-Request-Id"
        const val ATTRIBUTE = "taxfiller.requestId"
        private val SAFE = Regex("^[A-Za-z0-9._-]{8,64}$")
    }
}

/**
 * Requires a valid bearer token on every path that is not listed as public, and exposes the caller
 * as a [Principal]. This authenticates only; each endpoint still decides what the caller may touch.
 */
class BearerAuthFilter(
    private val verifier: TokenVerifier,
    private val publicPaths: List<String>,
    private val mapper: ObjectMapper,
) : OncePerRequestFilter() {
    private val matcher = AntPathMatcher()

    override fun doFilterInternal(
        request: HttpServletRequest,
        response: HttpServletResponse,
        chain: FilterChain,
    ) {
        val path = request.requestURI.removePrefix(request.contextPath)
        val isPublic = publicPaths.any { matcher.match(it, path) }
        val header = request.getHeader("Authorization")
        val token = header?.takeIf { it.startsWith("Bearer ", ignoreCase = true) }?.substring(7)?.trim()

        if (token.isNullOrEmpty()) {
            if (isPublic) return chain.doFilter(request, response)
            return reject(request, response, "unauthenticated")
        }
        val principal =
            try {
                verifier.verify(token)
            } catch (_: InvalidTokenException) {
                return reject(request, response, "invalid_token")
            }
        request.setAttribute(PRINCIPAL, principal)
        MDC.put("actor", principal.auditActor)
        try {
            chain.doFilter(request, response)
        } finally {
            MDC.remove("actor")
        }
    }

    private fun reject(
        request: HttpServletRequest,
        response: HttpServletResponse,
        code: String,
    ) {
        response.status = HttpServletResponse.SC_UNAUTHORIZED
        response.contentType = MediaType.APPLICATION_PROBLEM_JSON_VALUE
        response.setHeader("WWW-Authenticate", "Bearer")
        val body =
            Problem(
                type = "https://taxfiller.example/problems/$code",
                title = "Sign in required",
                status = 401,
                code = code,
                requestId = request.getAttribute(RequestIdFilter.ATTRIBUTE) as? String,
            )
        mapper.writeValue(response.outputStream, body)
    }

    companion object {
        const val PRINCIPAL = "taxfiller.principal"
    }
}

/** Lets a controller method take a `Principal` parameter. */
class PrincipalArgumentResolver : HandlerMethodArgumentResolver {
    override fun supportsParameter(parameter: MethodParameter): Boolean = parameter.parameterType == Principal::class.java

    override fun resolveArgument(
        parameter: MethodParameter,
        mavContainer: ModelAndViewContainer?,
        webRequest: NativeWebRequest,
        binderFactory: WebDataBinderFactory?,
    ): Any =
        webRequest.getAttribute(BearerAuthFilter.PRINCIPAL, NativeWebRequest.SCOPE_REQUEST) as? Principal
            ?: throw UnauthorizedException()
}
