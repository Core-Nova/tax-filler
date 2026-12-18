package bg.taxfiller.identity.controller

import bg.taxfiller.identity.dto.EndedSessionsDto
import bg.taxfiller.identity.dto.SessionListDto
import bg.taxfiller.identity.mapper.AdminMapper
import bg.taxfiller.identity.service.OwnSessionService
import bg.taxfiller.security.authz.Requires
import bg.taxfiller.security.authz.ResourceTypes
import org.springframework.http.ResponseEntity
import org.springframework.security.core.annotation.AuthenticationPrincipal
import org.springframework.security.oauth2.jwt.Jwt
import org.springframework.web.bind.annotation.DeleteMapping
import org.springframework.web.bind.annotation.GetMapping
import org.springframework.web.bind.annotation.PathVariable
import org.springframework.web.bind.annotation.PostMapping
import org.springframework.web.bind.annotation.RequestMapping
import org.springframework.web.bind.annotation.RestController

/** The signed-in user's own sessions (D11). The owner's token only: a delegated token (with `act`) is refused with 403. */
@RestController
@RequestMapping("/users/me/sessions")
class OwnSessionController(
    private val service: OwnSessionService,
    private val mapper: AdminMapper,
) {
    @GetMapping
    @Requires("account.manage", resource = ResourceTypes.SELF)
    fun list(
        @AuthenticationPrincipal jwt: Jwt,
    ): SessionListDto {
        val current = jwt.getClaimAsString("sid")
        return SessionListDto(service.list(mapper.self(jwt)).map { mapper.toDto(it, current) })
    }

    @DeleteMapping("/{id}")
    @Requires("account.manage", resource = ResourceTypes.SELF)
    fun signOut(
        @AuthenticationPrincipal jwt: Jwt,
        @PathVariable id: String,
    ): ResponseEntity<Void> {
        service.revoke(mapper.self(jwt), id)
        return ResponseEntity.noContent().build()
    }

    @PostMapping("/sign-out-everywhere")
    @Requires("account.manage", resource = ResourceTypes.SELF)
    fun signOutEverywhere(
        @AuthenticationPrincipal jwt: Jwt,
    ): ResponseEntity<Void> {
        service.revokeAll(mapper.self(jwt))
        return ResponseEntity.noContent().build()
    }

    /** Ends every other session of the owner and keeps this one (G17); 409 `session_required` for a token without a session. */
    @PostMapping("/sign-out-others")
    @Requires("account.manage", resource = ResourceTypes.SELF)
    fun signOutOthers(
        @AuthenticationPrincipal jwt: Jwt,
    ): EndedSessionsDto = EndedSessionsDto(service.revokeOthers(mapper.self(jwt), jwt.getClaimAsString("sid")))
}
