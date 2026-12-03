package bg.taxfiller.identity.controller

import bg.taxfiller.identity.config.MfaLoginSession
import bg.taxfiller.identity.config.PendingStep
import bg.taxfiller.identity.model.CodeOutcome
import bg.taxfiller.identity.service.MfaAlreadyEnabledException
import bg.taxfiller.identity.service.SecondFactorService
import bg.taxfiller.identity.service.TotpEnrolmentService
import bg.taxfiller.security.authz.NoPermission
import bg.taxfiller.web.versioning.Unversioned
import jakarta.servlet.http.HttpServletRequest
import jakarta.servlet.http.HttpServletResponse
import org.springframework.http.HttpStatus
import org.springframework.http.ResponseEntity
import org.springframework.security.core.Authentication
import org.springframework.security.web.csrf.CsrfToken
import org.springframework.web.bind.annotation.GetMapping
import org.springframework.web.bind.annotation.PostMapping
import org.springframework.web.bind.annotation.RequestParam
import org.springframework.web.bind.annotation.RestController
import java.util.UUID

/** Why the second sign-in step needs no permission (the authorization matrix reads it). */
private const val SIGN_IN_STEP = "sign-in step: only the session that just passed the password, before any token"

/**
 * The second step of the browser sign-in: enter a code, or enrol first (staff accounts must have a
 * second factor). The session is held back by MfaGateFilter until one of these pages succeeds.
 */
@RestController
@Unversioned
class MfaLoginController(
    private val session: MfaLoginSession,
    private val secondFactor: SecondFactorService,
    private val enrolment: TotpEnrolmentService,
    private val languages: PageLanguages,
) {
    @GetMapping("/login/otp")
    @NoPermission(SIGN_IN_STEP)
    fun verifyPage(
        request: HttpServletRequest,
        response: HttpServletResponse,
        csrf: CsrfToken,
    ): ResponseEntity<String> {
        val step = session.step(request) ?: return redirectAway(response)
        if (step == PendingStep.ENROL) return redirectTo(request, PendingStep.ENROL)
        // a session that already saw its recovery codes asks for a fresh code, the first one is spent
        session.hold(request, PendingStep.VERIFY)
        return html(HttpStatus.OK, MfaPages.verify(languages.of(request), csrf, null))
    }

    @PostMapping("/login/otp")
    @NoPermission(SIGN_IN_STEP)
    fun verify(
        request: HttpServletRequest,
        response: HttpServletResponse,
        authentication: Authentication,
        csrf: CsrfToken,
        @RequestParam(required = false) code: String?,
    ): ResponseEntity<String> {
        if (session.step(request) != PendingStep.VERIFY && session.step(request) != PendingStep.RECOVERY) return redirectAway(response)
        return when (secondFactor.verify(userId(authentication), code.orEmpty())) {
            CodeOutcome.OK -> finish(request, response, authentication)
            CodeOutcome.INVALID -> html(HttpStatus.UNAUTHORIZED, MfaPages.verify(languages.of(request), csrf, Msg.CODE_INVALID))
            CodeOutcome.LOCKED -> html(HttpStatus.TOO_MANY_REQUESTS, MfaPages.locked(languages.of(request)))
        }
    }

    @GetMapping("/login/otp/enrol")
    @NoPermission(SIGN_IN_STEP)
    fun enrolPage(
        request: HttpServletRequest,
        response: HttpServletResponse,
        authentication: Authentication,
        csrf: CsrfToken,
    ): ResponseEntity<String> {
        if (session.step(request) != PendingStep.ENROL) return redirectAway(response)
        return enrolForm(request, authentication, csrf, null, HttpStatus.OK)
    }

    @PostMapping("/login/otp/enrol")
    @NoPermission(SIGN_IN_STEP)
    fun enrol(
        request: HttpServletRequest,
        response: HttpServletResponse,
        authentication: Authentication,
        csrf: CsrfToken,
        @RequestParam(required = false) code: String?,
    ): ResponseEntity<String> {
        if (session.step(request) != PendingStep.ENROL) return redirectAway(response)
        val result = secondFactor.activate(userId(authentication), code.orEmpty())
        return when (result.outcome) {
            CodeOutcome.OK -> {
                session.hold(request, PendingStep.RECOVERY)
                html(HttpStatus.OK, MfaPages.recoveryCodes(languages.of(request), csrf, result.recoveryCodes))
            }
            CodeOutcome.INVALID -> enrolForm(request, authentication, csrf, Msg.CODE_INVALID, HttpStatus.UNAUTHORIZED)
            CodeOutcome.LOCKED -> html(HttpStatus.TOO_MANY_REQUESTS, MfaPages.locked(languages.of(request)))
        }
    }

    /** "I saved them": finishes the sign-in that enrolment started. */
    @PostMapping("/login/otp/done")
    @NoPermission(SIGN_IN_STEP)
    fun done(
        request: HttpServletRequest,
        response: HttpServletResponse,
        authentication: Authentication,
    ): ResponseEntity<String> {
        if (session.step(request) != PendingStep.RECOVERY) return redirectAway(response)
        return finish(request, response, authentication)
    }

    private fun enrolForm(
        request: HttpServletRequest,
        authentication: Authentication,
        csrf: CsrfToken,
        error: Msg?,
        status: HttpStatus,
    ): ResponseEntity<String> =
        try {
            html(status, MfaPages.enrol(languages.of(request), csrf, enrolment.begin(userId(authentication)), error))
        } catch (_: MfaAlreadyEnabledException) {
            session.hold(request, PendingStep.VERIFY)
            redirectTo(request, PendingStep.VERIFY)
        }

    private fun finish(
        request: HttpServletRequest,
        response: HttpServletResponse,
        authentication: Authentication,
    ): ResponseEntity<String> {
        session.finishWithSecondFactor(request, response, authentication)
        return ResponseEntity.status(response.status).build()
    }

    private fun redirectTo(
        request: HttpServletRequest,
        step: PendingStep,
    ): ResponseEntity<String> =
        ResponseEntity
            .status(HttpStatus.FOUND)
            .header("Location", request.contextPath + step.page)
            .build()

    private fun redirectAway(response: HttpServletResponse): ResponseEntity<String> {
        response.status = HttpStatus.FOUND.value()
        return ResponseEntity.status(HttpStatus.FOUND).header("Location", "/login").build()
    }

    private fun userId(authentication: Authentication): UUID = UUID.fromString(authentication.name)

    private fun html(
        status: HttpStatus,
        body: String,
    ): ResponseEntity<String> = PageLayout.response(status, body)
}
