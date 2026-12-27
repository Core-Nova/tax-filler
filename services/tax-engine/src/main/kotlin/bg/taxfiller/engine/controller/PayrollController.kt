package bg.taxfiller.engine.controller

import bg.taxfiller.engine.dto.CivilContractResponse
import bg.taxfiller.engine.dto.PayrollDeclarationsResponse
import bg.taxfiller.engine.dto.PayrollLayoutResponse
import bg.taxfiller.engine.dto.PayrollResponse
import bg.taxfiller.engine.model.CivilContractInput
import bg.taxfiller.engine.model.EngineAccess
import bg.taxfiller.engine.model.PayrollDeclarationsInput
import bg.taxfiller.engine.model.PayrollInput
import bg.taxfiller.engine.rules.RulePacks
import bg.taxfiller.engine.service.PayrollService
import bg.taxfiller.security.Principal
import bg.taxfiller.security.authz.NoPermission
import org.springframework.web.bind.annotation.GetMapping
import org.springframework.web.bind.annotation.PathVariable
import org.springframework.web.bind.annotation.PostMapping
import org.springframework.web.bind.annotation.RequestBody
import org.springframework.web.bind.annotation.RestController

/**
 * Payroll of one month (TX11): codes and tables, one person's pay, a civil contract, declarations 1 and 6 as data. Stateless as every
 * computation here: the caller sends what it is allowed to see and nothing is stored, so there is no ownership to check. 404
 * `payroll_not_defined` for a pack without `payroll.yaml`. The caller holds the feature flag.
 */
@RestController
class PayrollController(
    private val service: PayrollService,
    private val packs: RulePacks,
) {
    @GetMapping("/{country}/{year}/payroll/layout")
    @NoPermission(EngineAccess.RULE_PACK)
    fun layout(
        @PathVariable country: String,
        @PathVariable year: Int,
        @Suppress("UNUSED_PARAMETER") principal: Principal,
    ): PayrollLayoutResponse = service.layout(packs.key(country, year))

    @PostMapping("/{country}/{year}/payroll/compute")
    @NoPermission(EngineAccess.STATELESS)
    fun compute(
        @PathVariable country: String,
        @PathVariable year: Int,
        @RequestBody body: PayrollInput,
        @Suppress("UNUSED_PARAMETER") principal: Principal,
    ): PayrollResponse = service.compute(packs.key(country, year), body)

    @PostMapping("/{country}/{year}/payroll/civil-contracts/compute")
    @NoPermission(EngineAccess.STATELESS)
    fun civil(
        @PathVariable country: String,
        @PathVariable year: Int,
        @RequestBody body: CivilContractInput,
        @Suppress("UNUSED_PARAMETER") principal: Principal,
    ): CivilContractResponse = service.civil(packs.key(country, year), body)

    @PostMapping("/{country}/{year}/payroll/declarations")
    @NoPermission(EngineAccess.STATELESS)
    fun declarations(
        @PathVariable country: String,
        @PathVariable year: Int,
        @RequestBody body: PayrollDeclarationsInput,
        @Suppress("UNUSED_PARAMETER") principal: Principal,
    ): PayrollDeclarationsResponse = service.declarations(packs.key(country, year), body)
}
