package bg.taxfiller.identity.controller

import bg.taxfiller.identity.dto.AppReturnRequest
import bg.taxfiller.identity.dto.LinkStartDto
import bg.taxfiller.identity.dto.SignInMethodsDto
import bg.taxfiller.identity.mapper.SignInMethodMapper
import bg.taxfiller.identity.service.AppReturnPolicy
import bg.taxfiller.identity.service.LinkStartRefusal
import bg.taxfiller.identity.service.RecentSignIn
import bg.taxfiller.identity.service.SignInMethodService
import bg.taxfiller.identity.service.UnlinkOutcome
import bg.taxfiller.security.authz.Requires
import bg.taxfiller.security.authz.ResourceTypes
import bg.taxfiller.web.ForbiddenException
import bg.taxfiller.web.NotFoundException
import bg.taxfiller.web.ProblemException
import jakarta.validation.Valid
import org.springframework.http.CacheControl
import org.springframework.http.HttpStatus
import org.springframework.http.ResponseEntity
import org.springframework.security.core.annotation.AuthenticationPrincipal
import org.springframework.security.oauth2.jwt.Jwt
import org.springframework.web.bind.annotation.DeleteMapping
import org.springframework.web.bind.annotation.GetMapping
import org.springframework.web.bind.annotation.PostMapping
import org.springframework.web.bind.annotation.RequestBody
import org.springframework.web.bind.annotation.RequestMapping
import org.springframework.web.bind.annotation.RestController
import java.util.UUID

/**
 * The owner's sign-in methods (GS07): list them, start linking Google, unlink Google. The owner in person only (a delegated
 * token gets 403 `owner_in_person_required`), like the other `/users/me` routes. Link and unlink need a recent sign-in of the
 * token's session (`sid`, G17): 403 `reauthentication_required` otherwise.
 */
@RestController
@RequestMapping("/users/me/sign-in-methods")
class SignInMethodController(
    private val service: SignInMethodService,
    private val appReturns: AppReturnPolicy,
) {
    @GetMapping
    @Requires("account.manage", resource = ResourceTypes.SELF)
    fun list(
        @AuthenticationPrincipal jwt: Jwt,
    ): SignInMethodsDto {
        val methods = service.methods(UUID.fromString(jwt.subject)) ?: throw NotFoundException("user_not_found")
        return SignInMethodMapper.toDto(methods, service.googleAvailable())
    }

    /**
     * Answers the identity page to open (one-time ticket, 10 minutes); 404 while Google is not available. The phone app may
     * name its registered redirect URI and a state to come back to; 400 `invalid_return_to` otherwise.
     */
    @PostMapping("/google")
    @Requires("account.manage", resource = ResourceTypes.SELF)
    fun startGoogleLink(
        @AuthenticationPrincipal jwt: Jwt,
        @Valid @RequestBody(required = false) body: AppReturnRequest?,
    ): ResponseEntity<LinkStartDto> {
        val target = appReturns.targetOf(body)
        val result = service.startGoogleLink(UUID.fromString(jwt.subject), jwt.getClaimAsString(SID))
        val start =
            result.start ?: throw when (result.refusal) {
                LinkStartRefusal.NOT_ALLOWED ->
                    ProblemException(
                        HttpStatus.FORBIDDEN,
                        "not_allowed_for_staff",
                        "Staff accounts cannot use Google",
                    )
                LinkStartRefusal.ALREADY_LINKED -> ProblemException(HttpStatus.CONFLICT, "already_linked", "Google is already linked")
                LinkStartRefusal.NOT_FOUND -> NotFoundException("user_not_found")
                LinkStartRefusal.REAUTHENTICATION_REQUIRED -> ForbiddenException(RecentSignIn.REAUTHENTICATION_REQUIRED)
                else -> NotFoundException()
            }
        val url = appReturns.withTarget(start.url, target)
        return ResponseEntity.ok().cacheControl(CacheControl.noStore()).body(SignInMethodMapper.toDto(start.copy(url = url)))
    }

    /** 409 `last_sign_in_method` while the account has no password: Google would be its only way in. */
    @DeleteMapping("/google")
    @Requires("account.manage", resource = ResourceTypes.SELF)
    fun unlinkGoogle(
        @AuthenticationPrincipal jwt: Jwt,
    ): ResponseEntity<Void> =
        when (service.unlinkGoogle(UUID.fromString(jwt.subject), jwt.getClaimAsString(SID))) {
            UnlinkOutcome.UNLINKED -> ResponseEntity.noContent().build()
            UnlinkOutcome.NOT_LINKED -> throw NotFoundException("not_linked")
            UnlinkOutcome.LAST_METHOD ->
                throw ProblemException(HttpStatus.CONFLICT, "last_sign_in_method", "Set a password before you unlink Google")
            UnlinkOutcome.REAUTHENTICATION_REQUIRED -> throw ForbiddenException(RecentSignIn.REAUTHENTICATION_REQUIRED)
        }

    private companion object {
        const val SID = "sid"
    }
}
