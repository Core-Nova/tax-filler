package bg.taxfiller.identity.controller

import bg.taxfiller.identity.dto.AccountantApplicationDto
import bg.taxfiller.identity.dto.AccountantProfileDto
import bg.taxfiller.identity.mapper.AccountantMapper
import bg.taxfiller.identity.mapper.AdminMapper
import bg.taxfiller.identity.mapper.LegalAcceptanceMapper
import bg.taxfiller.identity.service.AccountantProfileService
import bg.taxfiller.security.authz.Requires
import bg.taxfiller.security.authz.ResourceTypes
import jakarta.validation.Valid
import org.springframework.security.core.annotation.AuthenticationPrincipal
import org.springframework.security.oauth2.jwt.Jwt
import org.springframework.web.bind.annotation.GetMapping
import org.springframework.web.bind.annotation.PostMapping
import org.springframework.web.bind.annotation.RequestBody
import org.springframework.web.bind.annotation.RequestMapping
import org.springframework.web.bind.annotation.RestController

/** The signed-in person's own accountant profile (N01): ask to be verified, and see where it stands. In person only. */
@RestController
@RequestMapping("/users/me/accountant-profile")
class AccountantProfileController(
    private val service: AccountantProfileService,
    private val admin: AdminMapper,
    private val mapper: AccountantMapper,
) {
    @GetMapping
    @Requires("account.manage", resource = ResourceTypes.SELF)
    fun get(
        @AuthenticationPrincipal jwt: Jwt,
    ): AccountantProfileDto = mapper.toDto(service.get(admin.self(jwt)))

    @PostMapping
    @Requires("account.manage", resource = ResourceTypes.SELF)
    fun submit(
        @AuthenticationPrincipal jwt: Jwt,
        @Valid @RequestBody body: AccountantApplicationDto,
    ): AccountantProfileDto =
        mapper.toDto(service.submit(admin.self(jwt), mapper.toApplication(body), LegalAcceptanceMapper.toModel(body.acceptances)))
}
