package bg.taxfiller.identity.controller

import bg.taxfiller.identity.config.ExternalSignIn
import bg.taxfiller.identity.config.GoogleGateFilter
import bg.taxfiller.identity.config.GoogleLoginSession
import bg.taxfiller.identity.config.GoogleRedirects
import bg.taxfiller.identity.config.IdentityProperties
import bg.taxfiller.identity.config.MfaLoginSession
import bg.taxfiller.identity.model.AppReturn
import bg.taxfiller.identity.model.AppReturnCheck
import bg.taxfiller.identity.model.ExternalRefusal
import bg.taxfiller.identity.model.PendingExternal
import bg.taxfiller.identity.service.AccountReauthenticationService
import bg.taxfiller.identity.service.AppReturnPolicy
import bg.taxfiller.identity.service.ExternalLinkConflictException
import bg.taxfiller.identity.service.ExternalSignInService
import bg.taxfiller.identity.service.SignInMethodService
import bg.taxfiller.security.authz.NoPermission
import bg.taxfiller.web.versioning.Unversioned
import jakarta.servlet.http.HttpServletRequest
import jakarta.servlet.http.HttpServletResponse
import org.springframework.http.HttpStatus
import org.springframework.http.ResponseEntity
import org.springframework.security.authentication.AnonymousAuthenticationToken
import org.springframework.security.core.Authentication
import org.springframework.security.core.context.SecurityContextHolder
import org.springframework.security.web.csrf.CsrfToken
import org.springframework.web.bind.annotation.GetMapping
import org.springframework.web.bind.annotation.PostMapping
import org.springframework.web.bind.annotation.RequestParam
import org.springframework.web.bind.annotation.RestController
import java.util.UUID

/** Why the Google pages need no permission (the authorization matrix reads it). */
private const val GOOGLE_PAGE = "sign-in page: the Google sign-up and link steps, decided on the interim state of this browser session"

/**
 * The terms page of a Google sign-up (GS05): an unknown Google account with no account at its address gets a new account
 * only after the person accepts the terms here. The page works on the interim state of this session alone; without one it
 * sends the browser back to the sign-in page.
 */
@RestController
@Unversioned
class GoogleSignUpController(
    private val languages: PageLanguages,
    private val session: GoogleLoginSession,
    private val service: ExternalSignInService,
    private val signIn: ExternalSignIn,
    private val props: IdentityProperties,
) {
    @GetMapping("/login/google/terms")
    @NoPermission(GOOGLE_PAGE)
    fun termsPage(
        request: HttpServletRequest,
        response: HttpServletResponse,
        csrf: CsrfToken,
    ): ResponseEntity<String>? {
        if (session.signUp(request) == null) return back(response, FAILED)
        return PageLayout.response(HttpStatus.OK, GooglePages.terms(languages.of(request), csrf, links(), missing = false))
    }

    @PostMapping("/login/google/terms")
    @NoPermission(GOOGLE_PAGE)
    fun accept(
        request: HttpServletRequest,
        response: HttpServletResponse,
        csrf: CsrfToken,
        @RequestParam(required = false) accept: String?,
    ): ResponseEntity<String>? {
        if (session.signUp(request) == null) return back(response, FAILED)
        if (accept != "yes") {
            return PageLayout.response(HttpStatus.BAD_REQUEST, GooglePages.terms(languages.of(request), csrf, links(), missing = true))
        }
        val pending = session.take(request, PendingExternal.SignUp::class.java) ?: return back(response, FAILED)
        val userId =
            try {
                service.createAccount(pending)
            } catch (_: ExternalLinkConflictException) {
                return back(response, ExternalRefusal.IN_USE.param)
            } ?: return back(response, FAILED)
        signIn.signIn(request, response, userId)
        return null
    }

    @PostMapping("/login/google/terms/cancel")
    @NoPermission(GOOGLE_PAGE)
    fun cancel(
        request: HttpServletRequest,
        response: HttpServletResponse,
    ): ResponseEntity<String>? {
        session.clear(request)
        return back(response, CANCELLED)
    }

    private fun links(): LegalLinks {
        val base = props.publicBaseUrl.trimEnd('/')
        return LegalLinks(
            terms = props.google.termsUrl.ifBlank { "$base/terms" },
            privacy = props.google.privacyUrl.ifBlank { "$base/privacy" },
        )
    }

    private fun back(
        response: HttpServletResponse,
        error: String,
    ): ResponseEntity<String>? {
        response.sendRedirect("/login?error=$error")
        return null
    }

    private companion object {
        const val FAILED = "google_failed"
        const val CANCELLED = "google_cancelled"
    }
}

/**
 * Linking Google from the account page (GS07). The page needs a signed-in identity session of the account the ticket was
 * made for, so a ticket opened in another person's browser links nothing (linking CSRF); the ticket is used up by the form
 * post, then the browser goes to Google and comes back to the web app's security page, or to the phone app's registered
 * redirect URI when the start named one (`return_to` and `state`, checked again on every step).
 */
@RestController
@Unversioned
@Suppress("LongParameterList") // constructor injection of the collaborators of one flow
class GoogleLinkController(
    private val languages: PageLanguages,
    private val session: GoogleLoginSession,
    private val mfa: MfaLoginSession,
    private val methods: SignInMethodService,
    private val service: ExternalSignInService,
    private val appReturns: AppReturnPolicy,
    private val redirects: GoogleRedirects,
) {
    @GetMapping("/login/google/link")
    @NoPermission(GOOGLE_PAGE)
    fun linkPage(
        request: HttpServletRequest,
        response: HttpServletResponse,
        authentication: Authentication,
        csrf: CsrfToken,
        @RequestParam(required = false) ticket: String?,
        @RequestParam(name = AppReturn.RETURN_TO, required = false) returnTo: String?,
        @RequestParam(name = AppReturn.STATE, required = false) state: String?,
    ): ResponseEntity<String>? {
        mfa.step(request)?.let {
            mfa.redirectToStepPage(request, response, it)
            return null
        }
        val lang = languages.of(request)
        val userId = userId(authentication)
        val back = appReturns.check(returnTo, state)
        val target = (back as? AppReturnCheck.Valid)?.target
        val usable = usable(ticket, back)
        if (usable == null || userId == null || !methods.ticketIsOpen(userId, usable)) {
            return PageLayout.response(HttpStatus.BAD_REQUEST, GooglePages.linkExpired(lang, exit(target, FAILED)))
        }
        return PageLayout.response(HttpStatus.OK, GooglePages.link(lang, csrf, usable, exit(target, CANCELLED), target))
    }

    @PostMapping("/login/google/link")
    @NoPermission(GOOGLE_PAGE)
    fun startLink(
        request: HttpServletRequest,
        response: HttpServletResponse,
        authentication: Authentication,
        @RequestParam(required = false) ticket: String?,
        @RequestParam(name = AppReturn.RETURN_TO, required = false) returnTo: String?,
        @RequestParam(name = AppReturn.STATE, required = false) state: String?,
    ): ResponseEntity<String>? {
        mfa.step(request)?.let {
            mfa.redirectToStepPage(request, response, it)
            return null
        }
        val userId = userId(authentication)
        val back = appReturns.check(returnTo, state)
        val target = (back as? AppReturnCheck.Valid)?.target
        val usable = usable(ticket, back)
        if (usable == null || userId == null || !methods.redeemTicket(userId, usable)) {
            return PageLayout.response(HttpStatus.BAD_REQUEST, GooglePages.linkExpired(languages.of(request), exit(target, FAILED)))
        }
        session.holdAccountLink(request, service.accountLink(userId), authentication, target)
        response.sendRedirect("${GooglePages.START_PATH}?purpose=link")
        return null
    }

    private fun userId(authentication: Authentication): UUID? = runCatching { UUID.fromString(authentication.name) }.getOrNull()

    /** The ticket, unless it is missing or the return target was refused (then nothing is looked up or used up). */
    private fun usable(
        ticket: String?,
        back: AppReturnCheck,
    ): String? = ticket?.takeIf { it.isNotBlank() && back != AppReturnCheck.Invalid }

    /** The page's way out: the web app's security page, or the phone app's way back with [result] (closes its browser). */
    private fun exit(
        target: AppReturn?,
        result: String,
    ): String = target?.let { redirects.accountLocation(GoogleRedirects.LINK_PARAM, result, it) } ?: redirects.securityPage()

    private companion object {
        const val FAILED = "google_failed"
        const val CANCELLED = "google_cancelled"
    }
}

/**
 * The proof of the person before deleting an account without a password (ADR 0002 follow-up). The ticket from
 * `POST /v1/users/me/reauthentication` is used up by the form post (CSRF token), then the browser goes to Google and comes back
 * to the web app's security page with `?deletion=reauthenticated` or a reason, or to the phone app's registered redirect URI
 * with the same value and the app's state when the start named one. No identity session is needed: the proof counts only
 * when Google signs in the very Google account linked to the ticket's account, and the browser's own sign-in, if any, is put
 * back unchanged.
 */
@RestController
@Unversioned
@Suppress("LongParameterList") // constructor injection of the collaborators of one flow
class GoogleReauthController(
    private val languages: PageLanguages,
    private val session: GoogleLoginSession,
    private val mfa: MfaLoginSession,
    private val reauthentication: AccountReauthenticationService,
    private val appReturns: AppReturnPolicy,
    private val redirects: GoogleRedirects,
) {
    @GetMapping("/login/google/confirm")
    @NoPermission(GOOGLE_PAGE)
    fun confirmPage(
        request: HttpServletRequest,
        response: HttpServletResponse,
        csrf: CsrfToken,
        @RequestParam(required = false) ticket: String?,
        @RequestParam(name = AppReturn.RETURN_TO, required = false) returnTo: String?,
        @RequestParam(name = AppReturn.STATE, required = false) state: String?,
    ): ResponseEntity<String>? {
        mfa.step(request)?.let {
            mfa.redirectToStepPage(request, response, it)
            return null
        }
        val lang = languages.of(request)
        val back = appReturns.check(returnTo, state)
        val target = (back as? AppReturnCheck.Valid)?.target
        if (back == AppReturnCheck.Invalid || ticket.isNullOrBlank() || !reauthentication.ticketIsOpen(ticket)) {
            return PageLayout.response(HttpStatus.BAD_REQUEST, GooglePages.confirmExpired(lang, exit(target, FAILED)))
        }
        return PageLayout.response(HttpStatus.OK, GooglePages.confirm(lang, csrf, ticket, exit(target, CANCELLED), target))
    }

    @PostMapping("/login/google/confirm")
    @NoPermission(GOOGLE_PAGE)
    fun startConfirm(
        request: HttpServletRequest,
        response: HttpServletResponse,
        @RequestParam(required = false) ticket: String?,
        @RequestParam(name = AppReturn.RETURN_TO, required = false) returnTo: String?,
        @RequestParam(name = AppReturn.STATE, required = false) state: String?,
    ): ResponseEntity<String>? {
        mfa.step(request)?.let {
            mfa.redirectToStepPage(request, response, it)
            return null
        }
        val back = appReturns.check(returnTo, state)
        val target = (back as? AppReturnCheck.Valid)?.target
        // a refused target uses nothing up: the ticket stays for a correct post
        val pending = ticket?.takeIf { it.isNotBlank() && back != AppReturnCheck.Invalid }?.let { reauthentication.redeem(it) }
        if (pending == null) {
            return PageLayout.response(HttpStatus.BAD_REQUEST, GooglePages.confirmExpired(languages.of(request), exit(target, FAILED)))
        }
        val current =
            SecurityContextHolder.getContext().authentication?.takeIf {
                it.isAuthenticated && it !is AnonymousAuthenticationToken
            }
        session.holdReauthentication(request, pending, current, target)
        response.sendRedirect("${GooglePages.START_PATH}?purpose=${GoogleGateFilter.PURPOSE_CONFIRM}")
        return null
    }

    /** The page's way out: the web app's security page, or the phone app's way back with [result] (closes its browser). */
    private fun exit(
        target: AppReturn?,
        result: String,
    ): String = target?.let { redirects.accountLocation(GoogleRedirects.DELETION_PARAM, result, it) } ?: redirects.securityPage()

    private companion object {
        const val FAILED = "google_failed"
        const val CANCELLED = "google_cancelled"
    }
}
