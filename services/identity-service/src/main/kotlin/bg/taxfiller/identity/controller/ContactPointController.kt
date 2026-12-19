package bg.taxfiller.identity.controller

import bg.taxfiller.identity.dto.ContactPointsDto
import bg.taxfiller.identity.mapper.AdminMapper
import bg.taxfiller.identity.service.ContactPointService
import bg.taxfiller.security.Scopes
import bg.taxfiller.security.TokenClaims
import bg.taxfiller.security.authz.NoPermission
import bg.taxfiller.security.authz.ServiceCall
import org.springframework.security.core.annotation.AuthenticationPrincipal
import org.springframework.security.oauth2.jwt.Jwt
import org.springframework.web.bind.annotation.GetMapping
import org.springframework.web.bind.annotation.PathVariable
import org.springframework.web.bind.annotation.RestController

/** For services only, one account at a time; not routed by the gateway. */
@RestController
class ContactPointController(
    private val service: ContactPointService,
    private val mapper: AdminMapper,
) {
    @GetMapping("/internal/accounts/{id}/contact-points")
    @NoPermission("services only: a client-credentials token with the scope contact-points:read, checked in ContactPointService")
    @ServiceCall(scope = Scopes.CONTACT_POINTS_READ)
    fun contactPoints(
        @AuthenticationPrincipal jwt: Jwt?,
        @PathVariable id: String,
    ): ContactPointsDto {
        val points = service.of(jwt?.let { TokenClaims.principal(it.claims) }, mapper.userId(id))
        return ContactPointsDto(points.email, points.phone)
    }
}
