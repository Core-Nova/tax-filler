package bg.taxfiller.identity.controller

import bg.taxfiller.identity.IdentityProperties
import bg.taxfiller.identity.config.AdminClientRequest
import bg.taxfiller.identity.config.GoogleLoginSession
import bg.taxfiller.identity.model.PendingExternal
import bg.taxfiller.identity.service.ExternalSignInAvailability
import bg.taxfiller.security.authz.NoPermission
import bg.taxfiller.web.versioning.Unversioned
import jakarta.servlet.http.HttpServletRequest
import jakarta.servlet.http.HttpServletResponse
import org.springframework.http.HttpStatus
import org.springframework.http.ResponseEntity
import org.springframework.security.web.csrf.CsrfToken
import org.springframework.web.bind.annotation.GetMapping
import org.springframework.web.bind.annotation.RestController

/** Why the sign-in pages need no permission (the authorization matrix reads it). */
internal const val SIGN_IN_PAGE = "sign-in page: an HTML form before any token, no stored data"

/**
 * The sign-in form and the sign-out confirmation (D20). The form itself is handled by Spring Security
 * (`POST /login`, `POST /logout`); these two GETs only draw the pages. The failure reason arrives as `?error=`.
 * The Google button (GS08) is drawn only while Google is available and the sign-in is not for the admin client.
 */
@RestController
@Unversioned
class LoginPageController(
    private val languages: PageLanguages,
    private val props: IdentityProperties,
    private val availability: ExternalSignInAvailability,
    private val google: GoogleLoginSession,
    private val adminClient: AdminClientRequest,
) {
    @GetMapping("/login")
    @NoPermission(SIGN_IN_PAGE)
    fun login(
        request: HttpServletRequest,
        response: HttpServletResponse,
        csrf: CsrfToken,
    ): ResponseEntity<String> {
        val googleOn = availability.google()
        val view =
            LoginView(
                // a bare ?error has no value: presence is what counts
                error = if (request.parameterMap.containsKey("error")) LoginError.of(request.getParameter("error").orEmpty()) else null,
                signedOut = request.parameterMap.containsKey("logout"),
                webBaseUrl = props.publicBaseUrl.trimEnd('/'),
                google = googleOn && !adminClient.requested(request, response),
                googleLinkPending = googleOn && google.live(request) is PendingExternal.Link,
            )
        return PageLayout.response(HttpStatus.OK, LoginPages.login(languages.of(request), csrf, view))
    }

    @GetMapping("/logout")
    @NoPermission(SIGN_IN_PAGE)
    fun logoutConfirmation(
        request: HttpServletRequest,
        csrf: CsrfToken,
    ): ResponseEntity<String> = PageLayout.response(HttpStatus.OK, LoginPages.logout(languages.of(request), csrf))
}
