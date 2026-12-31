package bg.taxfiller.identity.controller

import bg.taxfiller.identity.dto.AccountTierDto
import bg.taxfiller.identity.dto.AccountantApplicationDto
import bg.taxfiller.identity.mapper.AccountantMapper
import bg.taxfiller.identity.mapper.AdminMapper
import bg.taxfiller.identity.mapper.LegalAcceptanceMapper
import bg.taxfiller.identity.service.AccountTierService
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

/** The signed-in person's account tier (AC02): see it, ask to become an accountant, go back to personal. In person only. */
@RestController
@RequestMapping("/users/me/tier")
class AccountTierController(
    private val service: AccountTierService,
    private val admin: AdminMapper,
    private val mapper: AccountantMapper,
) {
    @GetMapping
    @Requires("account.manage", resource = ResourceTypes.SELF)
    fun get(
        @AuthenticationPrincipal jwt: Jwt,
    ): AccountTierDto = mapper.toDto(service.summary(admin.self(jwt)))

    @PostMapping("/upgrade")
    @Requires("account.manage", resource = ResourceTypes.SELF)
    fun upgrade(
        @AuthenticationPrincipal jwt: Jwt,
        @Valid @RequestBody body: AccountantApplicationDto,
    ): AccountTierDto {
        val accepted = LegalAcceptanceMapper.toModel(body.acceptances)
        return mapper.toDto(service.requestUpgrade(admin.self(jwt), mapper.toApplication(body), accepted))
    }

    @PostMapping("/downgrade")
    @Requires("account.manage", resource = ResourceTypes.SELF)
    fun downgrade(
        @AuthenticationPrincipal jwt: Jwt,
    ): AccountTierDto = mapper.toDto(service.downgrade(admin.self(jwt)))
}
