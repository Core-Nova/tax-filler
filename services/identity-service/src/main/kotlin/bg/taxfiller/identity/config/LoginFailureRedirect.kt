package bg.taxfiller.identity.config

import jakarta.servlet.http.HttpServletRequest
import jakarta.servlet.http.HttpServletResponse
import org.springframework.security.authentication.DisabledException
import org.springframework.security.authentication.LockedException
import org.springframework.security.core.AuthenticationException
import org.springframework.security.web.DefaultRedirectStrategy
import org.springframework.security.web.authentication.AuthenticationFailureHandler

/**
 * A failed password sign-in goes back to the form with the reason in `?error=`: nothing (wrong credentials),
 * `locked` or `unverified`. The page words every reason so that it also fits an address with no account
 * (the lock and the unverified checks run before the password check), so the redirect never confirms an address.
 */
class LoginFailureRedirect : AuthenticationFailureHandler {
    private val redirects = DefaultRedirectStrategy()

    override fun onAuthenticationFailure(
        request: HttpServletRequest,
        response: HttpServletResponse,
        exception: AuthenticationException,
    ) {
        val reason =
            when (exception) {
                is LockedException -> "locked"
                is DisabledException -> "unverified"
                else -> ""
            }
        val query = if (reason.isEmpty()) "error" else "error=$reason"
        redirects.sendRedirect(request, response, "/login?$query")
    }
}
