package bg.taxfiller.identity.config

import bg.taxfiller.identity.model.AppReturn
import bg.taxfiller.identity.model.ExternalIdentity
import bg.taxfiller.identity.model.ExternalLinkOutcome
import bg.taxfiller.identity.model.ExternalProvider
import bg.taxfiller.identity.model.ExternalRefusal
import bg.taxfiller.identity.model.ExternalSignInOutcome
import bg.taxfiller.identity.model.PendingExternal
import bg.taxfiller.identity.model.Reauthenticate
import bg.taxfiller.identity.service.AccountReauthenticationService
import bg.taxfiller.identity.service.AppReturnPolicy
import bg.taxfiller.identity.service.ExternalSignInAvailability
import bg.taxfiller.identity.service.ExternalSignInService
import jakarta.servlet.FilterChain
import jakarta.servlet.http.HttpServletRequest
import jakarta.servlet.http.HttpServletResponse
import org.slf4j.LoggerFactory
import org.springframework.security.core.Authentication
import org.springframework.security.core.AuthenticationException
import org.springframework.security.oauth2.client.authentication.OAuth2AuthenticationToken
import org.springframework.security.oauth2.core.OAuth2AuthenticationException
import org.springframework.security.oauth2.core.oidc.user.OidcUser
import org.springframework.security.web.authentication.AuthenticationFailureHandler
import org.springframework.security.web.authentication.AuthenticationSuccessHandler
import org.springframework.stereotype.Component
import org.springframework.web.filter.OncePerRequestFilter
import org.springframework.web.util.UriComponentsBuilder

/**
 * Where the Google flow sends the browser: the sign-in page with a reason, or after a link or re-authentication the web app's
 * security page, or the phone app's registered redirect URI with its state when the step was opened from the app.
 */
@Component
class GoogleRedirects(
    private val props: IdentityProperties,
    private val appReturns: AppReturnPolicy,
) {
    fun toLogin(
        response: HttpServletResponse,
        query: String,
    ) = response.sendRedirect("/login?$query")

    fun toAccount(
        response: HttpServletResponse,
        result: String,
        back: AppReturn? = null,
    ) = response.sendRedirect(accountLocation(LINK_PARAM, result, back))

    /** The way back of a re-authentication for account deletion: `?deletion=reauthenticated` or a reason. */
    fun toAccountDeletion(
        response: HttpServletResponse,
        result: String,
        back: AppReturn? = null,
    ) = response.sendRedirect(accountLocation(DELETION_PARAM, result, back))

    /** `<web app>/account/security?<param>=<result>`, or the app's `<redirect URI>?<param>=<result>&state=...`. */
    fun accountLocation(
        param: String,
        result: String,
        back: AppReturn?,
    ): String =
        back?.let { appReturns.location(it, param, result) } ?: UriComponentsBuilder
            .fromUriString(securityPage())
            .queryParam(param, result)
            .build()
            .toUriString()

    /** The web app's security page, without a result (the identity pages' "cancel" on the web). */
    fun securityPage(): String = "${props.publicBaseUrl.trimEnd('/')}$SECURITY_PATH"

    companion object {
        const val SECURITY_PATH = "/account/security"
        const val LINK_PARAM = "google"
        const val DELETION_PARAM = "deletion"
        const val LINK_QUERY = "google=link"
        const val TERMS_PATH = "/login/google/terms"
    }
}

/**
 * Signs an account in after Google exactly as after a password (GS06): the same second-factor policy, pages and
 * finishing steps (`MfaAuthenticationSuccessHandler`), with a session that carries [AccountAuthentications.FACTOR_GOOGLE].
 */
@Component
class ExternalSignIn(
    private val authentications: AccountAuthentications,
    private val afterFirstFactor: MfaAuthenticationSuccessHandler,
) {
    fun signIn(
        request: HttpServletRequest,
        response: HttpServletResponse,
        userId: java.util.UUID,
    ) {
        val authentication = authentications.google(userId)
        authentications.store(request, response, authentication)
        afterFirstFactor.onAuthenticationSuccess(request, response, authentication)
    }
}

/**
 * After Spring validated Google's answer (state, PKCE, ID token with nonce): decides which of our accounts this is. Spring
 * has put Google's sign-in in the session; it never stays there: it is replaced by our account's sign-in, by nothing (an
 * interim state or a refusal), or by the owner's own sign-in again (a link from the account page).
 */
@Suppress("LongParameterList") // constructor injection of the collaborators of one flow
@Component
class GoogleSignInSuccessHandler(
    private val service: ExternalSignInService,
    private val reauthentication: AccountReauthenticationService,
    private val session: GoogleLoginSession,
    private val authentications: AccountAuthentications,
    private val signIn: ExternalSignIn,
    private val adminClient: AdminClientRequest,
    private val redirects: GoogleRedirects,
) : AuthenticationSuccessHandler {
    override fun onAuthenticationSuccess(
        request: HttpServletRequest,
        response: HttpServletResponse,
        authentication: Authentication,
    ) {
        val identity = identityOf(authentication)
        val reauth = session.take(request, Reauthenticate::class.java)
        if (reauth != null) {
            // the browser's own sign-in goes back unchanged: a re-authentication proves the person, it signs nobody in
            authentications.store(request, response, session.previous(request))
            val back = session.appReturn(request)
            session.clear(request)
            redirects.toAccountDeletion(response, reauthentication.confirm(reauth, identity).param, back)
            return
        }
        val accountLink = session.take(request, PendingExternal.LinkFromAccount::class.java)
        if (accountLink != null) {
            finishAccountLink(request, response, accountLink, identity)
            return
        }
        authentications.store(request, response, null)
        request.getSession(false)?.removeAttribute(MfaLoginSession.ATTRIBUTE)
        session.clear(request)
        if (adminClient.requested(request, response)) {
            redirects.toLogin(response, "error=${ExternalRefusal.NOT_ALLOWED.param}")
            return
        }
        val outcome = service.resolve(identity)
        service.pendingFor(identity, outcome)?.let { session.hold(request, it) }
        when (outcome) {
            is ExternalSignInOutcome.SignIn -> signIn.signIn(request, response, outcome.userId)
            is ExternalSignInOutcome.NeedsProof -> redirects.toLogin(response, GoogleRedirects.LINK_QUERY)
            ExternalSignInOutcome.NewAccount -> response.sendRedirect(GoogleRedirects.TERMS_PATH)
            is ExternalSignInOutcome.Refused -> redirects.toLogin(response, "error=${outcome.reason.param}")
        }
    }

    private fun finishAccountLink(
        request: HttpServletRequest,
        response: HttpServletResponse,
        pending: PendingExternal.LinkFromAccount,
        identity: ExternalIdentity,
    ) {
        val resume = session.resumeOf(request, pending.userId)
        val back = session.appReturn(request)
        authentications.store(request, response, resume)
        session.clear(request)
        if (resume == null) {
            redirects.toAccount(response, FAILED, back)
            return
        }
        when (val outcome = service.linkFromAccount(pending.userId, identity)) {
            ExternalLinkOutcome.Linked -> redirects.toAccount(response, "linked", back)
            is ExternalLinkOutcome.Refused -> redirects.toAccount(response, outcome.reason.param, back)
        }
    }

    private fun identityOf(authentication: Authentication): ExternalIdentity {
        val user = (authentication as OAuth2AuthenticationToken).principal as OidcUser
        return ExternalIdentity(ExternalProvider.GOOGLE, user.subject, user.email, user.emailVerified == true)
    }

    private companion object {
        const val FAILED = "google_failed"
    }
}

/**
 * A Google sign-in that did not get through: cancelled at Google, provider unreachable, or a check failed (state, nonce,
 * audience, issuer, expiry, signature). Logged with the error code only. A link from the account page returns there.
 */
@Component
class GoogleSignInFailureHandler(
    private val session: GoogleLoginSession,
    private val authentications: AccountAuthentications,
    private val redirects: GoogleRedirects,
) : AuthenticationFailureHandler {
    private val log = LoggerFactory.getLogger(GoogleSignInFailureHandler::class.java)

    override fun onAuthenticationFailure(
        request: HttpServletRequest,
        response: HttpServletResponse,
        exception: AuthenticationException,
    ) {
        val code = (exception as? OAuth2AuthenticationException)?.error?.errorCode ?: "unknown"
        val reason = reasonOf(code)
        log.info("google sign-in failed code={}", code)
        val back = session.appReturn(request)
        if (session.take(request, Reauthenticate::class.java) != null) {
            authentications.store(request, response, session.previous(request))
            session.clear(request)
            redirects.toAccountDeletion(response, reason, back)
            return
        }
        val accountLink = session.take(request, PendingExternal.LinkFromAccount::class.java)
        if (accountLink != null) {
            session.resumeOf(request, accountLink.userId)?.let { authentications.store(request, response, it) }
            session.clear(request)
            redirects.toAccount(response, reason, back)
            return
        }
        session.clear(request)
        redirects.toLogin(response, "error=$reason")
    }

    companion object {
        const val CANCELLED = "google_cancelled"
        const val UNAVAILABLE = "google_unavailable"
        const val FAILED = "google_failed"

        fun reasonOf(code: String): String =
            when (code) {
                "access_denied" -> CANCELLED
                "invalid_token_response", "server_error", "temporarily_unavailable" -> UNAVAILABLE
                else -> FAILED
            }
    }
}

/**
 * The door of the Google paths: with the flag off or no client id they do not exist (404, whatever the method). Before
 * the browser goes to Google it also refuses the admin client, sends a session that owes its second factor back to the
 * code page, and answers "provider unavailable" when the discovery document cannot be read.
 */
@Suppress("LongParameterList") // a filter built in SecurityConfig from the beans of one flow
class GoogleGateFilter(
    private val availability: ExternalSignInAvailability,
    private val registrations: GoogleClientRegistrations,
    private val session: GoogleLoginSession,
    private val mfa: MfaLoginSession,
    private val adminClient: AdminClientRequest,
    private val redirects: GoogleRedirects,
) : OncePerRequestFilter() {
    override fun shouldNotFilter(request: HttpServletRequest): Boolean = PREFIXES.none { pathOf(request).startsWith(it) }

    override fun doFilterInternal(
        request: HttpServletRequest,
        response: HttpServletResponse,
        chain: FilterChain,
    ) {
        val path = pathOf(request)
        val known = path == GoogleClientConfig.START_PATH || path == GoogleClientConfig.CALLBACK_PATH || path.startsWith(PAGES)
        if (!known || !availability.google()) {
            response.sendError(HttpServletResponse.SC_NOT_FOUND)
            return
        }
        if (path == GoogleClientConfig.START_PATH && !mayStart(request, response)) return
        chain.doFilter(request, response)
    }

    /** False when the start was answered here instead of going on to Google. */
    private fun mayStart(
        request: HttpServletRequest,
        response: HttpServletResponse,
    ): Boolean {
        mfa.step(request)?.let {
            mfa.redirectToStepPage(request, response, it)
            return false
        }
        // only the account page's own starts keep a waiting link or re-authentication; a plain start drops it
        if (request.getParameter(PURPOSE) !in ACCOUNT_PURPOSES) session.clear(request)
        val fromAccount = session.fromAccountPage(request)
        val refusal =
            when {
                !fromAccount && adminClient.requested(request, response) ->
                    ExternalRefusal.NOT_ALLOWED.param
                registrations.findByRegistrationId(GoogleClientRegistrations.REGISTRATION_ID) == null ->
                    GoogleSignInFailureHandler.UNAVAILABLE
                else -> null
            }
        if (refusal == null) return true
        if (fromAccount) {
            val reauth = session.live(request) is Reauthenticate
            val back = session.appReturn(request)
            session.clear(request)
            if (reauth) redirects.toAccountDeletion(response, refusal, back) else redirects.toAccount(response, refusal, back)
        } else {
            redirects.toLogin(response, "error=$refusal")
        }
        return false
    }

    private fun pathOf(request: HttpServletRequest): String = request.requestURI.removePrefix(request.contextPath)

    companion object {
        const val PAGES = "/login/google"
        const val PURPOSE = "purpose"
        const val PURPOSE_LINK = "link"
        const val PURPOSE_CONFIRM = "confirm"
        private val ACCOUNT_PURPOSES = setOf(PURPOSE_LINK, PURPOSE_CONFIRM)
        private val PREFIXES = listOf("/oauth2/authorization/", "/login/oauth2/", PAGES)
    }
}
