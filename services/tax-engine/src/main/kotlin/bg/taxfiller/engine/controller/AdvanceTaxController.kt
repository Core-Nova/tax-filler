package bg.taxfiller.engine.controller

import bg.taxfiller.engine.dto.AdvanceTaxLayoutResponse
import bg.taxfiller.engine.dto.AdvanceTaxResponse
import bg.taxfiller.engine.model.AdvanceTaxInput
import bg.taxfiller.engine.model.EngineAccess
import bg.taxfiller.engine.rules.RulePacks
import bg.taxfiller.engine.service.AdvanceTaxService
import bg.taxfiller.security.Principal
import bg.taxfiller.security.authz.NoPermission
import org.springframework.web.bind.annotation.GetMapping
import org.springframework.web.bind.annotation.PathVariable
import org.springframework.web.bind.annotation.PostMapping
import org.springframework.web.bind.annotation.RequestBody
import org.springframework.web.bind.annotation.RestController

/**
 * The quarterly advance tax of a person, form 4001 as data (TX23): what its form asks, and the computation. Stateless: the amounts travel in the request and are kept nowhere, so
 * no permission (PV06); a token is required. Behind flag `portal.advance_tax` for the caller's `sub` (404 while off).
 */
@RestController
class AdvanceTaxController(
    private val service: AdvanceTaxService,
    private val packs: RulePacks,
) {
    @GetMapping("/{country}/{year}/advance-tax/layout")
    @NoPermission(EngineAccess.RULE_PACK)
    fun layout(
        @PathVariable country: String,
        @PathVariable year: Int,
        principal: Principal,
    ): AdvanceTaxLayoutResponse = service.layout(packs.key(country, year), principal.subject)

    @PostMapping("/{country}/{year}/advance-tax/compute")
    @NoPermission(EngineAccess.STATELESS)
    fun compute(
        @PathVariable country: String,
        @PathVariable year: Int,
        @RequestBody body: AdvanceTaxInput,
        principal: Principal,
    ): AdvanceTaxResponse = service.compute(packs.key(country, year), body, principal.subject)
}
