package bg.taxfiller.identity.config

import jakarta.servlet.http.HttpServletRequest
import jakarta.servlet.http.HttpServletResponse
import org.springframework.security.core.Authentication
import org.springframework.security.core.context.SecurityContextHolder
import org.springframework.security.oauth2.core.endpoint.OAuth2ParameterNames
import org.springframework.security.oauth2.server.authorization.authentication.OAuth2AuthorizationCodeRequestAuthenticationToken
import org.springframework.security.web.DefaultRedirectStrategy
import org.springframework.security.web.authentication.AuthenticationSuccessHandler
import org.springframework.web.util.UriComponentsBuilder
import org.springframework.web.util.UriUtils
import java.nio.charset.StandardCharsets

/**
 * Answers a granted authorization request like Spring Authorization Server does (redirect to the client with `code` and
 * `state`) and then ends the identity browser session (P09). The client (BFF, admin BFF) holds the sign-in from here on, so
 * identity keeps no single sign-on behind it: after "Sign out" on a shared computer the next "Sign in" asks for the password
 * again instead of passing silently on a still-live identity cookie, and "sign out everywhere" leaves no identity session that
 * could hand out new tokens. A link from the account page then proves the person with a password at `/login?google=link`.
 */
class SignInSessionEnd : AuthenticationSuccessHandler {
    private val redirects = DefaultRedirectStrategy()

    override fun onAuthenticationSuccess(
        request: HttpServletRequest,
        response: HttpServletResponse,
        authentication: Authentication,
    ) {
        val granted = authentication as OAuth2AuthorizationCodeRequestAuthenticationToken
        val target = UriComponentsBuilder.fromUriString(granted.redirectUri!!)
        target.queryParam(OAuth2ParameterNames.CODE, granted.authorizationCode!!.tokenValue)
        granted.state?.takeIf { it.isNotBlank() }?.let {
            target.queryParam(OAuth2ParameterNames.STATE, UriUtils.encode(it, StandardCharsets.UTF_8))
        }
        SecurityContextHolder.clearContext()
        request.getSession(false)?.invalidate()
        redirects.sendRedirect(request, response, target.build(true).toUriString())
    }
}
