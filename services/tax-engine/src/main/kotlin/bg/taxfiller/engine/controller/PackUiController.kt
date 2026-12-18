package bg.taxfiller.engine.controller

import bg.taxfiller.contracts.taxengine.GetPackUiEndpoint
import bg.taxfiller.contracts.taxengine.PackUi
import bg.taxfiller.engine.mapper.PackContractMapper
import bg.taxfiller.engine.model.EngineAccess
import bg.taxfiller.engine.rules.RulePacks
import bg.taxfiller.engine.service.PackHeaderService
import bg.taxfiller.security.authz.NoPermission
import org.springframework.web.bind.annotation.GetMapping
import org.springframework.web.bind.annotation.RestController

/**
 * The country wording of the screens (CY18): the `ui` messages of a jurisdiction's pack, so the client names the tax
 * authority, the personal number and the forms of the country it shows. Rule pack data only: no permission.
 *
 * C17 pilot: implements the generated [GetPackUiEndpoint] (libs/contract-servers) and answers the contract's [PackUi];
 * the mapping is repeated for the source scanners, see [PackController].
 */
@RestController
class PackUiController(
    private val service: PackHeaderService,
    private val packs: RulePacks,
) : GetPackUiEndpoint {
    @GetMapping("/{country}/{year}/ui")
    @NoPermission(EngineAccess.RULE_PACK)
    override fun getPackUi(
        country: String,
        year: Int,
    ): PackUi = PackContractMapper.ui(service.ui(packs.key(country, year)))
}
