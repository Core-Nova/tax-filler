package bg.taxfiller.identity.config

import bg.taxfiller.identity.model.StaffRoles
import bg.taxfiller.identity.repository.UserRepository
import jakarta.servlet.FilterChain
import jakarta.servlet.http.HttpServletRequest
import jakarta.servlet.http.HttpServletResponse
import org.springframework.security.authentication.AnonymousAuthenticationToken
import org.springframework.security.core.context.SecurityContextHolder
import org.springframework.web.filter.OncePerRequestFilter
import org.springframework.web.util.UriComponentsBuilder
import java.util.UUID

/**
 * Keeps people without a staff role out of the admin client at the door: a signed-in user who asks
 * for a code for `taxfiller-admin` is sent back to the client with `access_denied`, and so is a session that signed in
 * through Google (A-GS-3). The token
 * customizer enforces the same rule again when the token is issued.
 */
class AdminClientGuardFilter(
    private val adminClient: IdentityProperties.Client,
    private val users: UserRepository,
) : OncePerRequestFilter() {
    override fun shouldNotFilter(request: HttpServletRequest): Boolean =
        request.requestURI.removePrefix(request.contextPath) != AUTHORIZE || request.getParameter("client_id") != adminClient.id

    override fun doFilterInternal(
        request: HttpServletRequest,
        response: HttpServletResponse,
        chain: FilterChain,
    ) {
        val authentication = SecurityContextHolder.getContext().authentication
        val signedIn = authentication != null && authentication.isAuthenticated && authentication !is AnonymousAuthenticationToken
        val userId = if (signedIn) runCatching { UUID.fromString(authentication.name) }.getOrNull() else null
        val viaGoogle = signedIn && AccountAuthentications.viaGoogle(authentication)
        if (!signedIn || isPasswordStaff(viaGoogle, userId)) {
            chain.doFilter(request, response)
            return
        }
        deny(request, response)
    }

    private fun isPasswordStaff(
        viaGoogle: Boolean,
        userId: UUID?,
    ): Boolean = !viaGoogle && userId != null && StaffRoles.hasAny(users.roles(userId))

    private fun deny(
        request: HttpServletRequest,
        response: HttpServletResponse,
    ) {
        val redirect = request.getParameter("redirect_uri")
        if (redirect == null || redirect !in adminClient.redirectUris) {
            response.sendError(HttpServletResponse.SC_FORBIDDEN)
            return
        }
        val target =
            UriComponentsBuilder
                .fromUriString(redirect)
                .queryParam("error", "access_denied")
                .apply { request.getParameter("state")?.let { queryParam("state", it) } }
                .build()
                .encode()
                .toUriString()
        response.sendRedirect(target)
    }

    private companion object {
        const val AUTHORIZE = "/oauth2/authorize"
    }
}
