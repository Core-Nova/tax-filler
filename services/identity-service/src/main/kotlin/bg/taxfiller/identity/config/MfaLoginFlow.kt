package bg.taxfiller.identity.config

import bg.taxfiller.identity.model.MfaRequirement
import bg.taxfiller.identity.service.MfaPolicy
import bg.taxfiller.identity.service.SignInService
import jakarta.servlet.FilterChain
import jakarta.servlet.http.HttpServletRequest
import jakarta.servlet.http.HttpServletResponse
import org.springframework.security.authentication.UsernamePasswordAuthenticationToken
import org.springframework.security.core.Authentication
import org.springframework.security.core.authority.SimpleGrantedAuthority
import org.springframework.security.core.context.SecurityContextHolder
import org.springframework.security.web.authentication.AuthenticationSuccessHandler
import org.springframework.security.web.authentication.SavedRequestAwareAuthenticationSuccessHandler
import org.springframework.security.web.context.HttpSessionSecurityContextRepository
import org.springframework.stereotype.Component
import org.springframework.web.filter.OncePerRequestFilter
import java.util.UUID

/** Where a half-finished sign-in stands: the password was accepted, a second step is still due. */
enum class PendingStep(
    val page: String,
) {
    VERIFY("/login/otp"),
    ENROL("/login/otp/enrol"),

    /** The first code was accepted and recovery codes were shown; only "continue" is left. */
    RECOVERY("/login/otp"),
}

/**
 * Keeps the state of a sign-in that is waiting for its second factor and finishes it. A session in
 * that state holds an authenticated password login, but [MfaGateFilter] lets it reach nothing except
 * the code pages, so no authorization code can be issued until the second factor is done.
 */
@Component
class MfaLoginSession(
    private val signIns: SignInService,
    private val google: GoogleLoginSession,
) {
    private val contexts = HttpSessionSecurityContextRepository()
    private val savedRequest = SavedRequestAwareAuthenticationSuccessHandler()

    fun hold(
        request: HttpServletRequest,
        step: PendingStep,
    ) {
        request.getSession(true).setAttribute(ATTRIBUTE, step)
    }

    fun step(request: HttpServletRequest): PendingStep? = request.getSession(false)?.getAttribute(ATTRIBUTE) as? PendingStep

    fun redirectToStepPage(
        request: HttpServletRequest,
        response: HttpServletResponse,
        step: PendingStep,
    ) = response.sendRedirect(request.contextPath + step.page)

    /** Sign-in is complete without a second factor: record it, make a Google link that waited for this proof, continue. */
    fun finishPasswordOnly(
        request: HttpServletRequest,
        response: HttpServletResponse,
        authentication: Authentication,
    ) {
        request.getSession(false)?.removeAttribute(ATTRIBUTE)
        signIns.completed(UUID.fromString(authentication.name), request.getHeader("User-Agent"))
        google.completeProof(request, authentication)
        savedRequest.onAuthenticationSuccess(request, response, authentication)
    }

    /** The code was accepted: mark the session as having used a second factor and continue to the saved request. */
    fun finishWithSecondFactor(
        request: HttpServletRequest,
        response: HttpServletResponse,
        authentication: Authentication,
    ) {
        val upgraded =
            UsernamePasswordAuthenticationToken.authenticated(
                authentication.principal,
                null,
                authentication.authorities + SimpleGrantedAuthority(FACTOR_OTP),
            )
        val context = SecurityContextHolder.createEmptyContext().also { it.authentication = upgraded }
        SecurityContextHolder.setContext(context)
        contexts.saveContext(context, request, response)
        request.getSession(false)?.removeAttribute(ATTRIBUTE)
        signIns.completed(UUID.fromString(authentication.name), request.getHeader("User-Agent"))
        google.completeProof(request, upgraded)
        savedRequest.onAuthenticationSuccess(request, response, upgraded)
    }

    companion object {
        const val ATTRIBUTE = "taxfiller.mfa.pending"

        /** Authority added to a session that used a second factor; the token customizer turns it into `amr`. */
        const val FACTOR_OTP = "FACTOR_OTP"
    }
}

/** After the password: staff and accounts with a second factor go to the code page, others straight on. */
@Component
class MfaAuthenticationSuccessHandler(
    private val policy: MfaPolicy,
    private val session: MfaLoginSession,
) : AuthenticationSuccessHandler {
    override fun onAuthenticationSuccess(
        request: HttpServletRequest,
        response: HttpServletResponse,
        authentication: Authentication,
    ) {
        val step =
            when (policy.requirementFor(UUID.fromString(authentication.name))) {
                MfaRequirement.NONE -> null
                MfaRequirement.VERIFY -> PendingStep.VERIFY
                MfaRequirement.ENROL -> PendingStep.ENROL
            }
        if (step == null) {
            session.finishPasswordOnly(request, response, authentication)
            return
        }
        session.hold(request, step)
        session.redirectToStepPage(request, response, step)
    }
}

/** Sends a session that still owes its second factor to the code page, whatever it asks for. */
class MfaGateFilter(
    private val session: MfaLoginSession,
) : OncePerRequestFilter() {
    override fun doFilterInternal(
        request: HttpServletRequest,
        response: HttpServletResponse,
        chain: FilterChain,
    ) {
        val step = session.step(request)
        val path = request.requestURI.removePrefix(request.contextPath)
        if (step != null && !isOpen(path)) {
            session.redirectToStepPage(request, response, step)
            return
        }
        chain.doFilter(request, response)
    }

    private fun isOpen(path: String): Boolean = OPEN_PREFIXES.any { path == it || path.startsWith("$it/") }

    private companion object {
        val OPEN_PREFIXES = listOf("/login", "/logout", "/assets", "/error", "/actuator")
    }
}
