package bg.taxfiller.engine.controller

import bg.taxfiller.engine.dto.ObligationQuestionsResponse
import bg.taxfiller.engine.dto.ObligationsRequest
import bg.taxfiller.engine.dto.ObligationsResponse
import bg.taxfiller.engine.model.EngineAccess
import bg.taxfiller.engine.rules.RulePacks
import bg.taxfiller.engine.service.ObligationService
import bg.taxfiller.security.Principal
import bg.taxfiller.security.authz.NoPermission
import org.springframework.web.bind.annotation.GetMapping
import org.springframework.web.bind.annotation.PathVariable
import org.springframework.web.bind.annotation.PostMapping
import org.springframework.web.bind.annotation.RequestBody
import org.springframework.web.bind.annotation.RestController

/**
 * What a person files and pays, and when (TX03): the questions of the short profile and the obligations its answers give.
 * Stateless: the answers travel in the request and are kept nowhere, so no permission (PV06); a token is required. Behind
 * flag `portal.obligations` for the caller's `sub` (404 while off).
 */
@RestController
class ObligationController(
    private val service: ObligationService,
    private val packs: RulePacks,
) {
    @GetMapping("/{country}/{year}/obligation-questions")
    @NoPermission(EngineAccess.RULE_PACK)
    fun questions(
        @PathVariable country: String,
        @PathVariable year: Int,
        principal: Principal,
    ): ObligationQuestionsResponse = service.questions(packs.key(country, year), principal.subject)

    @PostMapping("/{country}/{year}/obligations")
    @NoPermission(EngineAccess.STATELESS)
    fun obligations(
        @PathVariable country: String,
        @PathVariable year: Int,
        @RequestBody body: ObligationsRequest,
        principal: Principal,
    ): ObligationsResponse = service.obligations(packs.key(country, year), body, principal.subject)
}
