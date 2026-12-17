package bg.taxfiller.identity.config

import jakarta.servlet.http.HttpServletRequest
import jakarta.servlet.http.HttpServletResponse
import org.springframework.security.authentication.DisabledException
import org.springframework.security.core.AuthenticationException
import org.springframework.security.web.DefaultRedirectStrategy
import org.springframework.security.web.authentication.AuthenticationFailureHandler

/**
 * A failed password sign-in goes back to the form: `?error` for a wrong password, an unknown address and a locked account
 * alike (one sentence that also mentions a possible lock), so neither the redirect nor the page confirms that an address
 * has an account or that a guess during a lock was right. `?error=unverified` only comes after the right password
 * (the account state is checked after it, `AccountStateAfterPassword`).
 */
class LoginFailureRedirect : AuthenticationFailureHandler {
    private val redirects = DefaultRedirectStrategy()

    override fun onAuthenticationFailure(
        request: HttpServletRequest,
        response: HttpServletResponse,
        exception: AuthenticationException,
    ) {
        val query = if (exception is DisabledException) "error=unverified" else "error"
        redirects.sendRedirect(request, response, "/login?$query")
    }
}
