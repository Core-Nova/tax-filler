package bg.taxfiller.engine.controller

import bg.taxfiller.engine.dto.CorporateLayoutResponse
import bg.taxfiller.engine.dto.CorporateResponse
import bg.taxfiller.engine.dto.CorporateReturnResponse
import bg.taxfiller.engine.model.CorporateAdvancesComputed
import bg.taxfiller.engine.model.CorporateAdvancesInput
import bg.taxfiller.engine.model.CorporateReturnInput
import bg.taxfiller.engine.model.CorporateSizeComputed
import bg.taxfiller.engine.model.CorporateSizeInput
import bg.taxfiller.engine.model.CorporateWithholdingComputed
import bg.taxfiller.engine.model.CorporateWithholdingInput
import bg.taxfiller.engine.model.EngineAccess
import bg.taxfiller.engine.rules.RulePacks
import bg.taxfiller.engine.service.CorporateService
import bg.taxfiller.security.Principal
import bg.taxfiller.security.authz.NoPermission
import org.springframework.web.bind.annotation.GetMapping
import org.springframework.web.bind.annotation.PathVariable
import org.springframework.web.bind.annotation.PostMapping
import org.springframework.web.bind.annotation.RequestBody
import org.springframework.web.bind.annotation.RestController

/**
 * Company tax of a year (TX13): lists for the forms, the return as a working paper, advance instalments, withholding tax and the size
 * category. Stateless as every computation here: nothing is stored, so there is no ownership to check. 404 `corporate_not_defined` for
 * a pack without `corporate.yaml`. The caller holds the feature flag.
 */
@RestController
class CorporateController(
    private val service: CorporateService,
    private val packs: RulePacks,
) {
    @GetMapping("/{country}/{year}/corporate/layout")
    @NoPermission(EngineAccess.RULE_PACK)
    fun layout(
        @PathVariable country: String,
        @PathVariable year: Int,
        @Suppress("UNUSED_PARAMETER") principal: Principal,
    ): CorporateLayoutResponse = service.layout(packs.key(country, year))

    @PostMapping("/{country}/{year}/corporate/return/compute")
    @NoPermission(EngineAccess.STATELESS)
    fun yearly(
        @PathVariable country: String,
        @PathVariable year: Int,
        @RequestBody body: CorporateReturnInput,
        @Suppress("UNUSED_PARAMETER") principal: Principal,
    ): CorporateReturnResponse = service.yearly(packs.key(country, year), body)

    @PostMapping("/{country}/{year}/corporate/advances/compute")
    @NoPermission(EngineAccess.STATELESS)
    fun advances(
        @PathVariable country: String,
        @PathVariable year: Int,
        @RequestBody body: CorporateAdvancesInput,
        @Suppress("UNUSED_PARAMETER") principal: Principal,
    ): CorporateResponse<CorporateAdvancesComputed> = service.advances(packs.key(country, year), body)

    @PostMapping("/{country}/{year}/corporate/withholding/compute")
    @NoPermission(EngineAccess.STATELESS)
    fun withholding(
        @PathVariable country: String,
        @PathVariable year: Int,
        @RequestBody body: CorporateWithholdingInput,
        @Suppress("UNUSED_PARAMETER") principal: Principal,
    ): CorporateResponse<CorporateWithholdingComputed> = service.withholding(packs.key(country, year), body)

    @PostMapping("/{country}/{year}/corporate/size/compute")
    @NoPermission(EngineAccess.STATELESS)
    fun size(
        @PathVariable country: String,
        @PathVariable year: Int,
        @RequestBody body: CorporateSizeInput,
        @Suppress("UNUSED_PARAMETER") principal: Principal,
    ): CorporateResponse<CorporateSizeComputed> = service.size(packs.key(country, year), body)
}
