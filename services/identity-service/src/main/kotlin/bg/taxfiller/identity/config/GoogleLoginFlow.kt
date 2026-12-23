package bg.taxfiller.identity.config

import bg.taxfiller.identity.model.AppReturn
import bg.taxfiller.identity.model.PendingExternal
import bg.taxfiller.identity.model.Reauthenticate
import bg.taxfiller.identity.repository.UserRepository
import bg.taxfiller.identity.service.ExternalSignInService
import jakarta.servlet.http.HttpServletRequest
import jakarta.servlet.http.HttpServletResponse
import org.slf4j.LoggerFactory
import org.springframework.security.authentication.UsernamePasswordAuthenticationToken
import org.springframework.security.core.Authentication
import org.springframework.security.core.authority.SimpleGrantedAuthority
import org.springframework.security.core.context.SecurityContextHolder
import org.springframework.security.core.userdetails.User
import org.springframework.security.web.context.HttpSessionSecurityContextRepository
import org.springframework.security.web.savedrequest.HttpSessionRequestCache
import org.springframework.stereotype.Component
import java.util.UUID

/**
 * The interim states of a Google flow (ADR 0002), kept only in the server-side session: no cookie of its own, no Google
 * token. Each is short-lived and taken out when used, so it works once. The link from the account page also keeps the
 * sign-in it started from, to put it back after the round trip through Google.
 */
@Component
class GoogleLoginSession(
    private val service: ExternalSignInService,
) {
    private val log = LoggerFactory.getLogger(GoogleLoginSession::class.java)

    fun hold(
        request: HttpServletRequest,
        pending: PendingExternal,
    ) {
        val session = request.getSession(true)
        session.setAttribute(PENDING, pending)
        session.removeAttribute(RETURN)
        if (pending !is PendingExternal.LinkFromAccount) session.removeAttribute(RESUME)
    }

    /** The live sign-up waiting for the terms, left in place (the form may be shown again). */
    fun signUp(request: HttpServletRequest): PendingExternal.SignUp? = live(request) as? PendingExternal.SignUp

    /** The live interim state, if any; a run-out one is dropped. */
    fun live(request: HttpServletRequest): PendingExternal? {
        val pending = request.getSession(false)?.getAttribute(PENDING) as? PendingExternal ?: return null
        if (service.isLive(pending)) return pending
        clear(request)
        return null
    }

    /** Takes a live interim state of [type] out of the session (single use). */
    fun <T : PendingExternal> take(
        request: HttpServletRequest,
        type: Class<T>,
    ): T? {
        val pending = live(request)?.takeIf { type.isInstance(it) } ?: return null
        // the remembered sign-in of an account link stays until the caller has put it back (then it calls clear)
        request.getSession(false)?.removeAttribute(PENDING)
        return type.cast(pending)
    }

    fun clear(request: HttpServletRequest) {
        request.getSession(false)?.apply {
            removeAttribute(PENDING)
            removeAttribute(RESUME)
            removeAttribute(RETURN)
        }
    }

    /**
     * Starts a link from the account page: remembers [current], the owner's sign-in, to restore after Google, and [back],
     * the phone app's way back when the step was opened from the app (null: the web app's security page).
     */
    fun holdAccountLink(
        request: HttpServletRequest,
        pending: PendingExternal.LinkFromAccount,
        current: Authentication,
        back: AppReturn? = null,
    ) {
        hold(request, pending)
        val session = request.getSession(true)
        session.setAttribute(RESUME, current)
        back?.let { session.setAttribute(RETURN, it) }
    }

    /** Where the waiting link or re-authentication goes back to: the phone app's target, or null for the web app. */
    fun appReturn(request: HttpServletRequest): AppReturn? = request.getSession(false)?.getAttribute(RETURN) as? AppReturn

    /**
     * Starts a re-authentication from the account page: remembers [current], whatever sign-in this browser had (maybe none,
     * maybe another account's), to put back unchanged after Google. The round trip proves the person; it signs nobody in.
     */
    fun holdReauthentication(
        request: HttpServletRequest,
        pending: Reauthenticate,
        current: Authentication?,
        back: AppReturn? = null,
    ) {
        hold(request, pending)
        val session = request.getSession(true)
        if (current == null) session.removeAttribute(RESUME) else session.setAttribute(RESUME, current)
        back?.let { session.setAttribute(RETURN, it) }
    }

    /** The sign-in a re-authentication started from, whoever it belongs to (null when there was none). */
    fun previous(request: HttpServletRequest): Authentication? = request.getSession(false)?.getAttribute(RESUME) as? Authentication

    /** True while the waiting state goes back to the web app's account page (a link or a re-authentication from there). */
    fun fromAccountPage(request: HttpServletRequest): Boolean =
        live(request).let {
            it is PendingExternal.LinkFromAccount ||
                it is Reauthenticate
        }

    /** The sign-in the account link started from, when it belongs to [userId]. */
    fun resumeOf(
        request: HttpServletRequest,
        userId: UUID,
    ): Authentication? {
        val resume = request.getSession(false)?.getAttribute(RESUME) as? Authentication ?: return null
        return resume.takeIf { it.name == userId.toString() }
    }

    /**
     * After a password sign-in (and its second factor, where due) that finished in this session: makes the link a matching
     * address was waiting for. A Google sign-in never completes a proof; any other account simply drops the waiting link.
     */
    fun completeProof(
        request: HttpServletRequest,
        authentication: Authentication,
    ) {
        val pending = take(request, PendingExternal.Link::class.java) ?: return
        clear(request)
        if (AccountAuthentications.viaGoogle(authentication)) return
        val userId = runCatching { UUID.fromString(authentication.name) }.getOrNull() ?: return
        if (!service.completeProof(pending, userId)) log.info("waiting outside link dropped {}", userId)
    }

    companion object {
        const val PENDING = "taxfiller.external.pending"
        const val RESUME = "taxfiller.external.resume"
        const val RETURN = "taxfiller.external.return"
    }
}

/** Builds the session sign-in of an account reached through Google, and tells whether a sign-in came that way. */
@Component
class AccountAuthentications(
    private val users: UserRepository,
    private val marks: BrowserSignInMarks,
) {
    private val contexts = HttpSessionSecurityContextRepository()

    /** The account [userId] signed in through Google: its roles plus [FACTOR_GOOGLE], which the token turns into `amr` `fed`. */
    fun google(userId: UUID): Authentication {
        val authorities = users.roles(userId).map { SimpleGrantedAuthority("ROLE_${it.name}") } + SimpleGrantedAuthority(FACTOR_GOOGLE)
        val principal = User(userId.toString(), "", authorities)
        return UsernamePasswordAuthenticationToken.authenticated(principal, null, authorities)
    }

    /** Puts [authentication] in the security context and the session (or empties both when null). */
    fun store(
        request: HttpServletRequest,
        response: HttpServletResponse,
        authentication: Authentication?,
    ) {
        // a new session id with every sign-in made here, as the sign-in filters do (no session fixation, P09)
        if (authentication != null) request.getSession(false)?.let { request.changeSessionId() }
        // single sign-on: the same account keeps its sign-in mark (a link or a re-authentication puts it back), another starts one
        request.getSession(authentication != null)?.let { marks.carryOrStamp(it, authentication) }
        val context = SecurityContextHolder.createEmptyContext().also { it.authentication = authentication }
        SecurityContextHolder.setContext(context)
        contexts.saveContext(context, request, response)
    }

    companion object {
        /** Authority of a session that signed in through Google instead of a password. */
        const val FACTOR_GOOGLE = "FACTOR_GOOGLE"

        fun viaGoogle(authentication: Authentication): Boolean = authentication.authorities.any { it.authority == FACTOR_GOOGLE }
    }
}

/** Whether the sign-in in progress is for the admin client, which never takes Google (A-GS-3): read from the saved request. */
@Component
class AdminClientRequest(
    private val props: IdentityProperties,
) {
    private val requests = HttpSessionRequestCache()

    fun requested(
        request: HttpServletRequest,
        response: HttpServletResponse,
    ): Boolean =
        requests
            .getRequest(request, response)
            ?.getParameterValues("client_id")
            ?.contains(props.clients.admin.id) == true
}
