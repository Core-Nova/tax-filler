package bg.taxfiller.engine.controller

import bg.taxfiller.engine.dto.MissingResponse
import bg.taxfiller.engine.dto.ValidationResponse
import bg.taxfiller.engine.model.CaseInput
import bg.taxfiller.engine.model.EngineAccess
import bg.taxfiller.engine.rules.RulePacks
import bg.taxfiller.engine.service.ComputationService
import bg.taxfiller.security.Principal
import bg.taxfiller.security.authz.NoPermission
import org.springframework.web.bind.annotation.PathVariable
import org.springframework.web.bind.annotation.PostMapping
import org.springframework.web.bind.annotation.RequestBody
import org.springframework.web.bind.annotation.RestController

/**
 * Stateless like the interview: every call carries the case it needs. A valid token is required,
 * but nothing here reads or stores anyone's data, so there is no ownership to check. `explain` is
 * the `steps` inside the computation. The computation's shape is its country adapter's (CY04; for BG the form 2001
 * computation of contracts/computation): the engine returns the adapter's document as it is. The path names the
 * jurisdiction (CY05); `LegacyYearController` serves the deprecated year-only alias.
 */
@RestController
class ComputationController(
    private val service: ComputationService,
    private val packs: RulePacks,
) {
    @PostMapping("/{country}/{year}/compute")
    @NoPermission(EngineAccess.STATELESS)
    fun compute(
        @PathVariable country: String,
        @PathVariable year: Int,
        @RequestBody body: CaseInput,
        @Suppress("UNUSED_PARAMETER") principal: Principal,
    ): Any = service.compute(packs.key(country, year), body).document

    @PostMapping("/{country}/{year}/validate")
    @NoPermission(EngineAccess.STATELESS)
    fun validate(
        @PathVariable country: String,
        @PathVariable year: Int,
        @RequestBody body: CaseInput,
        @Suppress("UNUSED_PARAMETER") principal: Principal,
    ): ValidationResponse = service.validate(packs.key(country, year), body)

    @PostMapping("/{country}/{year}/missing")
    @NoPermission(EngineAccess.STATELESS)
    fun missing(
        @PathVariable country: String,
        @PathVariable year: Int,
        @RequestBody body: CaseInput,
        @Suppress("UNUSED_PARAMETER") principal: Principal,
    ): MissingResponse = service.missing(packs.key(country, year), body)
}
