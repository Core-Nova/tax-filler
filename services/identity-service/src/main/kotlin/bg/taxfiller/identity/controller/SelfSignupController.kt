package bg.taxfiller.identity.controller

import bg.taxfiller.identity.dto.FirmSelfJoinRequest
import bg.taxfiller.identity.dto.SelfSignupDto
import bg.taxfiller.identity.mapper.SelfSignupMapper
import bg.taxfiller.identity.service.FirmSelfJoinService
import bg.taxfiller.identity.service.SelfSignupReadService
import bg.taxfiller.security.Scopes
import bg.taxfiller.security.TokenClaims
import bg.taxfiller.security.authz.NoPermission
import bg.taxfiller.security.authz.Requires
import bg.taxfiller.security.authz.ResourceTypes
import bg.taxfiller.security.authz.ServiceCall
import jakarta.validation.Valid
import org.springframework.http.CacheControl
import org.springframework.http.ResponseEntity
import org.springframework.security.core.annotation.AuthenticationPrincipal
import org.springframework.security.oauth2.jwt.Jwt
import org.springframework.web.bind.annotation.GetMapping
import org.springframework.web.bind.annotation.PathVariable
import org.springframework.web.bind.annotation.PostMapping
import org.springframework.web.bind.annotation.RequestBody
import org.springframework.web.bind.annotation.RestController
import java.util.UUID

/** AF56 (flag `portal.self_signup`; off: 404): joining a firm from its public page, and practice-service's read of a sign-up. */
@RestController
class SelfSignupController(
    private val joins: FirmSelfJoinService,
    private val reads: SelfSignupReadService,
    private val mapper: SelfSignupMapper,
) {
    @PostMapping("/firm-self-joins")
    @Requires("firm.join", resource = ResourceTypes.SELF)
    fun join(
        @AuthenticationPrincipal jwt: Jwt,
        @Valid @RequestBody body: FirmSelfJoinRequest,
    ): ResponseEntity<Map<String, String>> {
        joins.join(UUID.fromString(jwt.subject), mapper.join(body))
        return ResponseEntity.accepted().body(mapOf("status" to "pending"))
    }

    @GetMapping("/internal/self-signups/{signupId}")
    @NoPermission("services only: a client-credentials token with the scope signups:read, checked in SelfSignupReadService")
    @ServiceCall(scope = Scopes.SIGNUPS_READ)
    fun read(
        @AuthenticationPrincipal jwt: Jwt?,
        @PathVariable signupId: UUID,
    ): ResponseEntity<SelfSignupDto> {
        val details = reads.read(jwt?.let { TokenClaims.principal(it.claims) }, signupId)
        return ResponseEntity.ok().cacheControl(CacheControl.noStore()).body(mapper.toDto(details))
    }
}
