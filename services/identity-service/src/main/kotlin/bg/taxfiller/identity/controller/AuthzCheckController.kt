package bg.taxfiller.identity.controller

import bg.taxfiller.identity.dto.AuthzCheckRequest
import bg.taxfiller.identity.dto.AuthzCheckResponse
import bg.taxfiller.identity.mapper.DelegationMapper
import bg.taxfiller.identity.service.AuthzCheckService
import bg.taxfiller.security.authz.NoPermission
import bg.taxfiller.security.authz.Resource
import jakarta.validation.Valid
import org.springframework.security.core.annotation.AuthenticationPrincipal
import org.springframework.security.oauth2.jwt.Jwt
import org.springframework.web.bind.annotation.PostMapping
import org.springframework.web.bind.annotation.RequestBody
import org.springframework.web.bind.annotation.RestController

/** D18: `POST /v1/authz/check`, the decision function as a call, for the caller's own token. Always 200 with the decision. */
@RestController
class AuthzCheckController(
    private val service: AuthzCheckService,
    private val mapper: DelegationMapper,
) {
    @PostMapping("/authz/check")
    @NoPermission("asks about the caller's own token; reads no stored record and answers only allow or deny")
    fun check(
        @AuthenticationPrincipal jwt: Jwt,
        @Valid @RequestBody body: AuthzCheckRequest,
    ): AuthzCheckResponse {
        val resource = body.resource!!
        val decision =
            service.check(
                mapper.subject(jwt),
                body.permission,
                Resource(resource.type, resource.id, resource.owner, resource.taxYear, resource.locked),
            )
        return mapper.toDto(decision)
    }
}
