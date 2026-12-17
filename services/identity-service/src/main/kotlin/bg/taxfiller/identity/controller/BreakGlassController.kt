package bg.taxfiller.identity.controller

import bg.taxfiller.identity.dto.BreakGlassListDto
import bg.taxfiller.identity.dto.BreakGlassRequestDto
import bg.taxfiller.identity.dto.BreakGlassSessionDto
import bg.taxfiller.identity.dto.BreakGlassTokenDto
import bg.taxfiller.identity.mapper.AdminMapper
import bg.taxfiller.identity.mapper.BreakGlassMapper
import bg.taxfiller.identity.service.BreakGlassService
import bg.taxfiller.security.TokenClaims
import bg.taxfiller.security.authz.Requires
import jakarta.validation.Valid
import org.springframework.http.HttpStatus
import org.springframework.security.core.annotation.AuthenticationPrincipal
import org.springframework.security.oauth2.jwt.Jwt
import org.springframework.web.bind.annotation.GetMapping
import org.springframework.web.bind.annotation.PathVariable
import org.springframework.web.bind.annotation.PostMapping
import org.springframework.web.bind.annotation.RequestBody
import org.springframework.web.bind.annotation.RequestMapping
import org.springframework.web.bind.annotation.ResponseStatus
import org.springframework.web.bind.annotation.RestController

/**
 * Break-glass sessions (PV13). Support asks (`breakglass.request`), an admin approves or rejects
 * (`breakglass.approve`), the requester opens the read-only token (`breakglass.request` again, and only their own
 * request). "My requests" and ending an opened session early (PV13b) are the requester's too. Each declares its staff
 * permission, so the decision function also demands a second factor and the admin client, and every call becomes a
 * decision record.
 */
@RestController
@RequestMapping("/admin/break-glass")
class BreakGlassController(
    private val service: BreakGlassService,
    private val admin: AdminMapper,
    private val mapper: BreakGlassMapper,
) {
    @PostMapping
    @ResponseStatus(HttpStatus.CREATED)
    @Requires("breakglass.request")
    fun request(
        @AuthenticationPrincipal jwt: Jwt,
        @Valid @RequestBody body: BreakGlassRequestDto,
    ): BreakGlassSessionDto = mapper.toDto(service.request(admin.caller(jwt), mapper.toRequest(body)))

    @GetMapping
    @Requires("breakglass.approve")
    fun pending(): BreakGlassListDto = BreakGlassListDto(service.pending().map(mapper::toDto))

    @GetMapping("/mine")
    @Requires("breakglass.request")
    fun mine(
        @AuthenticationPrincipal jwt: Jwt,
    ): BreakGlassListDto = BreakGlassListDto(service.mine(admin.caller(jwt)).map(mapper::toDto))

    @PostMapping("/{id}/end")
    @Requires("breakglass.request")
    fun end(
        @AuthenticationPrincipal jwt: Jwt,
        @PathVariable id: String,
    ): BreakGlassSessionDto = mapper.toDto(service.end(admin.caller(jwt), mapper.sessionId(id)))

    @PostMapping("/{id}/approve")
    @Requires("breakglass.approve")
    fun approve(
        @AuthenticationPrincipal jwt: Jwt,
        @PathVariable id: String,
    ): BreakGlassSessionDto = mapper.toDto(service.decide(admin.caller(jwt), mapper.sessionId(id), approve = true))

    @PostMapping("/{id}/reject")
    @Requires("breakglass.approve")
    fun reject(
        @AuthenticationPrincipal jwt: Jwt,
        @PathVariable id: String,
    ): BreakGlassSessionDto = mapper.toDto(service.decide(admin.caller(jwt), mapper.sessionId(id), approve = false))

    @PostMapping("/{id}/token")
    @Requires("breakglass.request")
    fun open(
        @AuthenticationPrincipal jwt: Jwt,
        @PathVariable id: String,
    ): BreakGlassTokenDto {
        val amr = TokenClaims.amr(jwt.getClaim<Any?>("amr"))
        return mapper.toDto(service.open(admin.caller(jwt), mapper.sessionId(id), amr))
    }
}
