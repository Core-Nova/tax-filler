package bg.taxfiller.engine.controller

import bg.taxfiller.contracts.taxengine.GetPackHeaderEndpoint
import bg.taxfiller.contracts.taxengine.PackHeader
import bg.taxfiller.engine.mapper.PackContractMapper
import bg.taxfiller.engine.model.EngineAccess
import bg.taxfiller.engine.rules.RulePacks
import bg.taxfiller.engine.service.PackHeaderService
import bg.taxfiller.security.authz.NoPermission
import org.springframework.web.bind.annotation.GetMapping
import org.springframework.web.bind.annotation.RestController

/**
 * The header of a jurisdiction's pack (CY05): currency, languages, version and deadline. filing-service reads the
 * currency of a new case here (CY06), so no service decides a currency itself. Rule pack data only: no permission.
 *
 * C17 pilot: implements the generated [GetPackHeaderEndpoint] (libs/contract-servers), which binds the path variables
 * and fixes the answer to the contract's [PackHeader]. The mapping is repeated here because the permission matrix and
 * the call map read routes from the controller's source; `pnpm contracts:check` fails when the two differ. No token is
 * answered 401 by the bearer filter, as before.
 */
@RestController
class PackController(
    private val service: PackHeaderService,
    private val packs: RulePacks,
) : GetPackHeaderEndpoint {
    @GetMapping("/{country}/{year}/pack")
    @NoPermission(EngineAccess.RULE_PACK)
    override fun getPackHeader(
        country: String,
        year: Int,
    ): PackHeader = PackContractMapper.header(service.header(packs.key(country, year)))
}
