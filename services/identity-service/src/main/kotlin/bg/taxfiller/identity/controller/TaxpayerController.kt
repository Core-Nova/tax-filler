package bg.taxfiller.identity.controller

import bg.taxfiller.identity.dto.TaxpayerDto
import bg.taxfiller.identity.mapper.TaxpayerMapper
import bg.taxfiller.identity.service.TaxpayerService
import bg.taxfiller.security.authz.Requires
import bg.taxfiller.security.authz.ResourceTypes
import org.springframework.security.core.annotation.AuthenticationPrincipal
import org.springframework.security.oauth2.jwt.Jwt
import org.springframework.web.bind.annotation.GetMapping
import org.springframework.web.bind.annotation.RequestMapping
import org.springframework.web.bind.annotation.RestController
import java.util.UUID

/** The signed-in person's own taxpayer (AC01), created on first use when missing. In person only. */
@RestController
@RequestMapping("/taxpayers")
class TaxpayerController(
    private val service: TaxpayerService,
    private val mapper: TaxpayerMapper,
) {
    @GetMapping("/me")
    @Requires("account.manage", resource = ResourceTypes.SELF)
    fun mine(
        @AuthenticationPrincipal jwt: Jwt,
    ): TaxpayerDto = mapper.toDto(service.self(UUID.fromString(jwt.subject)))
}
