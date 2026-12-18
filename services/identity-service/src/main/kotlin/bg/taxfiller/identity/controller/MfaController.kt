package bg.taxfiller.identity.controller

import bg.taxfiller.identity.dto.MfaCodeRequest
import bg.taxfiller.identity.dto.MfaEnrolmentDto
import bg.taxfiller.identity.dto.MfaStatusDto
import bg.taxfiller.identity.dto.RecoveryCodesDto
import bg.taxfiller.identity.mapper.AdminMapper
import bg.taxfiller.identity.model.ActivationResult
import bg.taxfiller.identity.model.CodeOutcome
import bg.taxfiller.identity.service.MfaAlreadyEnabledException
import bg.taxfiller.identity.service.RecentSignIn
import bg.taxfiller.identity.service.SecondFactorService
import bg.taxfiller.identity.service.TotpEnrolmentService
import bg.taxfiller.security.authz.Requires
import bg.taxfiller.security.authz.ResourceTypes
import bg.taxfiller.web.ConflictException
import bg.taxfiller.web.ProblemException
import jakarta.validation.Valid
import org.springframework.http.HttpStatus
import org.springframework.security.core.annotation.AuthenticationPrincipal
import org.springframework.security.oauth2.jwt.Jwt
import org.springframework.web.bind.annotation.GetMapping
import org.springframework.web.bind.annotation.PostMapping
import org.springframework.web.bind.annotation.RequestBody
import org.springframework.web.bind.annotation.RequestMapping
import org.springframework.web.bind.annotation.RestController
import java.util.UUID

/**
 * Second-factor self-service for a signed-in user (D06). The client draws the QR code from `otpauthUri`. Starting an
 * enrolment and replacing the recovery codes need a recent sign-in of the token's session (G17): 403 `reauthentication_required`.
 */
@RestController
@RequestMapping("/users/me/mfa")
class MfaController(
    private val enrolment: TotpEnrolmentService,
    private val secondFactor: SecondFactorService,
    private val recent: RecentSignIn,
    private val mapper: AdminMapper,
) {
    @GetMapping
    @Requires("account.manage", resource = ResourceTypes.SELF)
    fun status(
        @AuthenticationPrincipal jwt: Jwt,
    ): MfaStatusDto = mapper.toDto(secondFactor.status(mapper.self(jwt)))

    /** Returns the same pending secret until it is confirmed; 409 once a second factor is active. */
    @PostMapping("/enrol")
    @Requires("account.manage", resource = ResourceTypes.SELF)
    fun enrol(
        @AuthenticationPrincipal jwt: Jwt,
    ): MfaEnrolmentDto =
        try {
            mapper.toDto(enrolment.begin(recentlySignedIn(jwt)))
        } catch (_: MfaAlreadyEnabledException) {
            throw ConflictException("mfa_already_enabled")
        }

    /** Confirms the first code; the response carries the ten recovery codes, shown only this once. */
    @PostMapping("/activate")
    @Requires("account.manage", resource = ResourceTypes.SELF)
    fun activate(
        @AuthenticationPrincipal jwt: Jwt,
        @Valid @RequestBody body: MfaCodeRequest,
    ): RecoveryCodesDto = codes(secondFactor.activate(mapper.self(jwt), body.code))

    @PostMapping("/recovery-codes")
    @Requires("account.manage", resource = ResourceTypes.SELF)
    fun regenerate(
        @AuthenticationPrincipal jwt: Jwt,
        @Valid @RequestBody body: MfaCodeRequest,
    ): RecoveryCodesDto = codes(secondFactor.regenerateRecoveryCodes(recentlySignedIn(jwt), body.code))

    /** The owner in person who signed in (or re-authenticated) in this token's session within the last minutes (G17). */
    private fun recentlySignedIn(jwt: Jwt): UUID {
        val userId = mapper.self(jwt)
        recent.require(userId, jwt.getClaimAsString("sid"))
        return userId
    }

    private fun codes(result: ActivationResult): RecoveryCodesDto =
        when (result.outcome) {
            CodeOutcome.OK -> RecoveryCodesDto(result.recoveryCodes)
            CodeOutcome.LOCKED -> throw ProblemException(HttpStatus.TOO_MANY_REQUESTS, "too_many_attempts", "Try again later")
            CodeOutcome.INVALID -> throw ProblemException(HttpStatus.BAD_REQUEST, "invalid_code", "The code is not valid")
        }
}
