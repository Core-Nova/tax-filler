package bg.taxfiller.identity.controller

import bg.taxfiller.identity.dto.LegalAcceptanceRequest
import bg.taxfiller.identity.dto.LegalAcceptancesDto
import bg.taxfiller.identity.mapper.AdminMapper
import bg.taxfiller.identity.mapper.FirmMapper
import bg.taxfiller.identity.mapper.LegalAcceptanceMapper
import bg.taxfiller.identity.service.LegalAcceptanceService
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
import java.util.UUID

/**
 * The accountant terms and the data processing addendum of the active firm (V46): every member sees what was accepted and
 * what is missing; only a partner (`firm.manage`), in person, accepts for the firm.
 */
@RestController
@RequestMapping("/firms/current/acceptances")
class FirmAcceptanceController(
    private val service: LegalAcceptanceService,
    private val firms: FirmMapper,
) {
    @GetMapping
    @Requires("firm.read", resource = ResourceTypes.ACTIVE_FIRM)
    fun list(
        @AuthenticationPrincipal jwt: Jwt,
    ): LegalAcceptancesDto = LegalAcceptanceMapper.toDto(service.ofFirm(firms.caller(jwt).firmId))

    @PostMapping
    @Requires("firm.manage", resource = ResourceTypes.ACTIVE_FIRM)
    fun accept(
        @AuthenticationPrincipal jwt: Jwt,
        @Valid @RequestBody body: LegalAcceptanceRequest,
    ): LegalAcceptancesDto =
        LegalAcceptanceMapper.toDto(service.acceptForFirm(firms.caller(jwt), LegalAcceptanceMapper.toModel(body.acceptances)))
}

/** The accountant terms of the signed-in individual accountant (V46). The person themselves only. */
@RestController
@RequestMapping("/users/me/accountant-profile/acceptances")
class AccountantAcceptanceController(
    private val service: LegalAcceptanceService,
    private val admin: AdminMapper,
) {
    @GetMapping
    @Requires("account.manage", resource = ResourceTypes.SELF)
    fun list(
        @AuthenticationPrincipal jwt: Jwt,
    ): LegalAcceptancesDto = LegalAcceptanceMapper.toDto(service.ofAccountant(self(jwt)))

    @PostMapping
    @Requires("account.manage", resource = ResourceTypes.SELF)
    fun accept(
        @AuthenticationPrincipal jwt: Jwt,
        @Valid @RequestBody body: LegalAcceptanceRequest,
    ): LegalAcceptancesDto =
        LegalAcceptanceMapper.toDto(service.acceptAsAccountant(self(jwt), LegalAcceptanceMapper.toModel(body.acceptances)))

    private fun self(jwt: Jwt): UUID = admin.self(jwt)
}
