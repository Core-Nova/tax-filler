package bg.taxfiller.engine.controller

import bg.taxfiller.engine.dto.PackDetailsResponse
import bg.taxfiller.engine.model.EngineAccess
import bg.taxfiller.engine.rules.RulePacks
import bg.taxfiller.engine.service.PackDetailsService
import bg.taxfiller.security.Principal
import bg.taxfiller.security.authz.NoPermission
import org.springframework.web.bind.annotation.GetMapping
import org.springframework.web.bind.annotation.PathVariable
import org.springframework.web.bind.annotation.RestController

/**
 * The details schema of a jurisdiction's pack (CY10): the personal details a return asks for, their types and which are
 * stored sealed, for whoever renders or checks them. Rule pack data only: no permission.
 */
@RestController
class PackDetailsController(
    private val packs: RulePacks,
    private val service: PackDetailsService,
) {
    @GetMapping("/{country}/{year}/details")
    @NoPermission(EngineAccess.RULE_PACK)
    fun details(
        @PathVariable country: String,
        @PathVariable year: Int,
        @Suppress("UNUSED_PARAMETER") principal: Principal,
    ): PackDetailsResponse = service.details(packs.key(country, year))
}
