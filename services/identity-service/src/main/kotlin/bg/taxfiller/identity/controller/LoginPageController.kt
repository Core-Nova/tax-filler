package bg.taxfiller.identity.controller

import bg.taxfiller.identity.IdentityProperties
import bg.taxfiller.security.authz.NoPermission
import bg.taxfiller.web.versioning.Unversioned
import jakarta.servlet.http.HttpServletRequest
import org.springframework.http.HttpStatus
import org.springframework.http.ResponseEntity
import org.springframework.security.web.csrf.CsrfToken
import org.springframework.web.bind.annotation.GetMapping
import org.springframework.web.bind.annotation.RestController

/** Why the sign-in pages need no permission (the authorization matrix reads it). */
private const val SIGN_IN_PAGE = "sign-in page: an HTML form before any token, no stored data"

/**
 * The sign-in form and the sign-out confirmation (D20). The form itself is handled by Spring Security
 * (`POST /login`, `POST /logout`); these two GETs only draw the pages. The failure reason arrives as `?error=`.
 */
@RestController
@Unversioned
class LoginPageController(
    private val languages: PageLanguages,
    private val props: IdentityProperties,
) {
    @GetMapping("/login")
    @NoPermission(SIGN_IN_PAGE)
    fun login(
        request: HttpServletRequest,
        csrf: CsrfToken,
    ): ResponseEntity<String> =
        PageLayout.response(
            HttpStatus.OK,
            LoginPages.login(
                languages.of(request),
                csrf,
                // a bare ?error has no value: presence is what counts
                if (request.parameterMap.containsKey("error")) LoginError.of(request.getParameter("error").orEmpty()) else null,
                request.parameterMap.containsKey("logout"),
                props.publicBaseUrl.trimEnd('/'),
            ),
        )

    @GetMapping("/logout")
    @NoPermission(SIGN_IN_PAGE)
    fun logoutConfirmation(
        request: HttpServletRequest,
        csrf: CsrfToken,
    ): ResponseEntity<String> = PageLayout.response(HttpStatus.OK, LoginPages.logout(languages.of(request), csrf))
}
