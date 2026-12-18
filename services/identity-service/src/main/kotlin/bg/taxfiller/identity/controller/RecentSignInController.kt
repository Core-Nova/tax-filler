package bg.taxfiller.identity.controller

import bg.taxfiller.identity.dto.PasswordReauthenticationRequest
import bg.taxfiller.identity.dto.RecentSignInDto
import bg.taxfiller.identity.mapper.AdminMapper
import bg.taxfiller.identity.service.RecentSignInService
import bg.taxfiller.security.authz.Requires
import bg.taxfiller.security.authz.ResourceTypes
import jakarta.validation.Valid
import org.springframework.http.CacheControl
import org.springframework.http.ResponseEntity
import org.springframework.security.core.annotation.AuthenticationPrincipal
import org.springframework.security.oauth2.jwt.Jwt
import org.springframework.web.bind.annotation.PostMapping
import org.springframework.web.bind.annotation.RequestBody
import org.springframework.web.bind.annotation.RestController

/**
 * Re-authentication with the password (G17): the owner in person types it again and the token's session (`sid`) counts as
 * signed in recently, which changing sign-in methods or the second factor needs. An account without a password proves itself
 * with Google instead (`POST /v1/users/me/reauthentication`), which counts the same.
 */
@RestController
class RecentSignInController(
    private val service: RecentSignInService,
    private val mapper: AdminMapper,
) {
    @PostMapping("/users/me/reauthentication/password")
    @Requires("account.manage", resource = ResourceTypes.SELF)
    fun withPassword(
        @AuthenticationPrincipal jwt: Jwt,
        @Valid @RequestBody body: PasswordReauthenticationRequest,
    ): ResponseEntity<RecentSignInDto> {
        val until = service.confirmPassword(mapper.self(jwt), jwt.getClaimAsString("sid"), body.password!!)
        return ResponseEntity.ok().cacheControl(CacheControl.noStore()).body(RecentSignInDto(until))
    }
}
