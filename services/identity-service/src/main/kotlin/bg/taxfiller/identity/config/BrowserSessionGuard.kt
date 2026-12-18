package bg.taxfiller.identity.config

import bg.taxfiller.identity.IdentityProperties
import bg.taxfiller.identity.model.BrowserSignIn
import bg.taxfiller.identity.service.BrowserSessionPolicy
import bg.taxfiller.identity.service.RecentSignIn
import jakarta.servlet.FilterChain
import jakarta.servlet.http.HttpServletRequest
import jakarta.servlet.http.HttpServletResponse
import jakarta.servlet.http.HttpSession
import org.slf4j.LoggerFactory
import org.springframework.security.core.Authentication
import org.springframework.security.core.context.SecurityContext
import org.springframework.security.core.context.SecurityContextHolder
import org.springframework.security.oauth2.core.endpoint.OAuth2ParameterNames
import org.springframework.security.oauth2.server.authorization.OAuth2AuthorizationService
import org.springframework.security.oauth2.server.authorization.OAuth2TokenType
import org.springframework.security.oauth2.server.authorization.authentication.OAuth2AuthorizationCodeRequestAuthenticationToken
import org.springframework.security.web.DefaultRedirectStrategy
import org.springframework.security.web.authentication.AuthenticationSuccessHandler
import org.springframework.security.web.authentication.session.ChangeSessionIdAuthenticationStrategy
import org.springframework.security.web.authentication.session.CompositeSessionAuthenticationStrategy
import org.springframework.security.web.authentication.session.SessionAuthenticationStrategy
import org.springframework.security.web.context.HttpSessionSecurityContextRepository
import org.springframework.stereotype.Component
import org.springframework.web.filter.OncePerRequestFilter
import org.springframework.web.util.UriComponentsBuilder
import org.springframework.web.util.UriUtils
import java.nio.charset.StandardCharsets
import java.time.Clock
import java.time.Instant
import java.util.UUID

/**
 * The [BrowserSignIn] mark in identity's HTTP session (single sign-on, decision of 2026-12-15): stamped when an account of
 * ours signs in, extended with every authorization the session hands a code for, read by [BrowserSessionGuardFilter].
 */
@Component
class BrowserSignInMarks(
    private val clock: Clock,
) {
    fun of(session: HttpSession): BrowserSignIn? = session.getAttribute(ATTRIBUTE) as? BrowserSignIn

    /** A fresh sign-in of [authentication] (a password sign-in): a new mark, no authorizations yet. */
    fun stamp(
        session: HttpSession,
        authentication: Authentication,
    ) {
        accountId(authentication)?.let { session.setAttribute(ATTRIBUTE, BrowserSignIn(it, clock.instant())) }
    }

    /**
     * A sign-in identity stores itself: the same account carries on with its mark (a link or a re-authentication puts the
     * sign-in back), another account starts a new one, and no sign-in drops it.
     */
    fun carryOrStamp(
        session: HttpSession,
        authentication: Authentication?,
    ) {
        val account = authentication?.let(::accountId)
        when {
            account == null -> session.removeAttribute(ATTRIBUTE)
            of(session)?.userId != account -> session.setAttribute(ATTRIBUTE, BrowserSignIn(account, clock.instant()))
        }
    }

    /** The session handed a code for [authorizationId]; a session without a mark counts as signed in when it was created. */
    fun record(
        session: HttpSession,
        authentication: Authentication,
        authorizationId: String,
    ) {
        val account = accountId(authentication) ?: return
        val current = of(session)?.takeIf { it.userId == account } ?: BrowserSignIn(account, Instant.ofEpochMilli(session.creationTime))
        session.setAttribute(ATTRIBUTE, current.withAuthorization(authorizationId))
    }

    /** Only our own accounts (the principal name is the user id); Google's interim sign-in in a callback is not one. */
    private fun accountId(authentication: Authentication): String? =
        authentication.name?.takeIf { name -> runCatching { UUID.fromString(name) }.isSuccess }

    companion object {
        const val ATTRIBUTE = "taxfiller.identity.browserSignIn"
    }
}

/** Stamps the mark on every sign-in through Spring's filters (form, `oauth2Login`), after the usual new session id. */
class SignInStampStrategy(
    private val marks: BrowserSignInMarks,
) : SessionAuthenticationStrategy {
    override fun onAuthentication(
        authentication: Authentication,
        request: HttpServletRequest,
        response: HttpServletResponse,
    ) {
        request.getSession(false)?.let { marks.stamp(it, authentication) }
    }

    companion object {
        /** Spring's default session fixation protection (change the id), then the stamp. */
        fun withFixationProtection(marks: BrowserSignInMarks): SessionAuthenticationStrategy =
            CompositeSessionAuthenticationStrategy(listOf(ChangeSessionIdAuthenticationStrategy(), SignInStampStrategy(marks)))
    }
}

/**
 * Answers a granted authorization request exactly like Spring Authorization Server's default (redirect to the client with
 * `code` and `state`), and first records the authorization in the session's mark, so that ending it ("Sign out") ends
 * this browser session too. identity's session itself lives on (single sign-on), except after a code for the admin client
 * ([adminClientId]): staff never get single sign-on, so that session ends right there.
 */
class AuthorizationResponseRecorder(
    private val authorizations: OAuth2AuthorizationService,
    private val marks: BrowserSignInMarks,
    private val adminClientId: String,
    private val recent: RecentSignIn,
) : AuthenticationSuccessHandler {
    private val redirects = DefaultRedirectStrategy()

    override fun onAuthenticationSuccess(
        request: HttpServletRequest,
        response: HttpServletResponse,
        authentication: Authentication,
    ) {
        val granted = authentication as OAuth2AuthorizationCodeRequestAuthenticationToken
        val code = granted.authorizationCode!!.tokenValue
        val signedIn = granted.principal as? Authentication
        val authorization = authorizations.findByToken(code, OAuth2TokenType(OAuth2ParameterNames.CODE))
        val session = request.getSession(false)
        if (session != null && signedIn != null && authorization != null) {
            marks.record(session, signedIn, authorization.id)
            // G17: the session's sign-in time is the browser's, not the code's (single sign-on hands codes out later)
            marks.of(session)?.let { recent.recordSignIn(authorization.id, it.signedInAt) }
        }
        if (granted.clientId == adminClientId) {
            SecurityContextHolder.clearContext()
            session?.invalidate()
        }
        val target = UriComponentsBuilder.fromUriString(granted.redirectUri!!)
        target.queryParam(OAuth2ParameterNames.CODE, code)
        granted.state?.takeIf { it.isNotBlank() }?.let {
            target.queryParam(OAuth2ParameterNames.STATE, UriUtils.encode(it, StandardCharsets.UTF_8))
        }
        redirects.sendRedirect(request, response, target.build(true).toUriString())
    }
}

/**
 * Ends identity's HTTP session before anything reads it when its sign-in may no longer be used ([BrowserSessionPolicy]):
 * the session that handed out a code whose session was ended ("Sign out", a device signed out), and every session of a
 * person whose sessions were all ended (sign out everywhere, deletion, admin lock) or who is locked or deleted. The request
 * then goes on without a sign-in: `/oauth2/authorize` and the link page send to `/login`, which asks again. The admin client
 * ([adminClientId]) never rides on single sign-on either: a session that already handed codes to another client is ended
 * when it asks for an admin code, so staff sign in (password and second factor) for the admin panel itself. Sits before
 * Spring's security context filter in both chains.
 */
class BrowserSessionGuardFilter(
    private val policy: BrowserSessionPolicy,
    private val marks: BrowserSignInMarks,
    private val adminClientId: String,
) : OncePerRequestFilter() {
    private val log = LoggerFactory.getLogger(BrowserSessionGuardFilter::class.java)

    override fun shouldNotFilter(request: HttpServletRequest): Boolean =
        request.requestURI.removePrefix(request.contextPath).startsWith(ASSETS)

    override fun doFilterInternal(
        request: HttpServletRequest,
        response: HttpServletResponse,
        chain: FilterChain,
    ) {
        request.getSession(false)?.let { session ->
            if (!usable(session) || reusedForAdmin(request, session)) {
                session.invalidate()
                SecurityContextHolder.clearContext()
                log.info("identity browser session ended: its sign-in was ended")
            }
        }
        chain.doFilter(request, response)
    }

    private fun usable(session: HttpSession): Boolean {
        val context = session.getAttribute(HttpSessionSecurityContextRepository.SPRING_SECURITY_CONTEXT_KEY) as? SecurityContext
        val authentication = context?.authentication?.takeIf { it.isAuthenticated } ?: return true
        val userId = runCatching { UUID.fromString(authentication.name) }.getOrNull() ?: return true
        val mark = marks.of(session)?.takeIf { it.userId == authentication.name }
        val signedInAt = mark?.signedInAt ?: Instant.ofEpochMilli(session.creationTime)
        return policy.usable(userId, signedInAt, mark?.authorizations.orEmpty())
    }

    private fun reusedForAdmin(
        request: HttpServletRequest,
        session: HttpSession,
    ): Boolean =
        request.requestURI.removePrefix(request.contextPath) == AUTHORIZE &&
            request.getParameter("client_id") == adminClientId &&
            !marks.of(session)?.authorizations.isNullOrEmpty()

    private companion object {
        const val ASSETS = "/assets/"
        const val AUTHORIZE = "/oauth2/authorize"
    }
}

/** The three parts of identity's single sign-on guard, for [bg.taxfiller.identity.SecurityConfig]. */
@Component
class BrowserSessionGuards(
    private val policy: BrowserSessionPolicy,
    private val marks: BrowserSignInMarks,
    private val authorizations: OAuth2AuthorizationService,
    private val recent: RecentSignIn,
    props: IdentityProperties,
) {
    private val adminClientId = props.clients.admin.id

    fun filter(): BrowserSessionGuardFilter = BrowserSessionGuardFilter(policy, marks, adminClientId)

    fun responseHandler(): AuthenticationSuccessHandler = AuthorizationResponseRecorder(authorizations, marks, adminClientId, recent)

    fun stampStrategy(): SessionAuthenticationStrategy = SignInStampStrategy.withFixationProtection(marks)
}
