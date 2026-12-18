package bg.taxfiller.engine.controller

import bg.taxfiller.engine.dto.PackHeaderResponse
import bg.taxfiller.engine.model.EngineAccess
import bg.taxfiller.engine.rules.RulePacks
import bg.taxfiller.engine.service.PackHeaderService
import bg.taxfiller.security.Principal
import bg.taxfiller.security.authz.NoPermission
import org.springframework.web.bind.annotation.GetMapping
import org.springframework.web.bind.annotation.PathVariable
import org.springframework.web.bind.annotation.RestController

/**
 * The header of a jurisdiction's pack (CY05): currency, languages, version and deadline. filing-service reads the
 * currency of a new case here (CY06), so no service decides a currency itself. Rule pack data only: no permission.
 */
@RestController
class PackController(
    private val service: PackHeaderService,
    private val packs: RulePacks,
) {
    @GetMapping("/{country}/{year}/pack")
    @NoPermission(EngineAccess.RULE_PACK)
    fun pack(
        @PathVariable country: String,
        @PathVariable year: Int,
        @Suppress("UNUSED_PARAMETER") principal: Principal,
    ): PackHeaderResponse = service.header(packs.key(country, year))
}
