package bg.taxfiller.engine.controller

import bg.taxfiller.engine.dto.CarryOverRequest
import bg.taxfiller.engine.dto.CarryOverResponse
import bg.taxfiller.engine.model.EngineAccess
import bg.taxfiller.engine.rules.RulePacks
import bg.taxfiller.engine.service.CarryOverService
import bg.taxfiller.security.Principal
import bg.taxfiller.security.authz.NoPermission
import org.springframework.web.bind.annotation.PathVariable
import org.springframework.web.bind.annotation.PostMapping
import org.springframework.web.bind.annotation.RequestBody
import org.springframework.web.bind.annotation.RestController

/**
 * Prefill suggestions for a new tax year from last year's answers (CY08). Stateless like the interview: the caller sends
 * the answers, nothing is stored (PV06: no permission here; filing-service authorizes the cases they come from).
 */
@RestController
class CarryOverController(
    private val service: CarryOverService,
    private val packs: RulePacks,
) {
    @PostMapping("/{country}/{year}/carryover")
    @NoPermission(EngineAccess.STATELESS)
    fun carryOver(
        @PathVariable country: String,
        @PathVariable year: Int,
        @RequestBody body: CarryOverRequest,
        @Suppress("UNUSED_PARAMETER") principal: Principal,
    ): CarryOverResponse = service.suggest(packs.key(country, year), body)
}
