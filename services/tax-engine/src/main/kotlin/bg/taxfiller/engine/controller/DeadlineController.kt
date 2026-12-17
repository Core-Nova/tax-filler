package bg.taxfiller.engine.controller

import bg.taxfiller.engine.RulePacks
import bg.taxfiller.engine.dto.DeadlinesResponse
import bg.taxfiller.engine.model.EngineAccess
import bg.taxfiller.engine.service.DeadlineService
import bg.taxfiller.security.Principal
import bg.taxfiller.security.authz.NoPermission
import org.springframework.web.bind.annotation.GetMapping
import org.springframework.web.bind.annotation.PathVariable
import org.springframework.web.bind.annotation.RestController

/**
 * The deadlines, obligations and penalties of a year's rule pack (AX11), read by work-service with the caller's token.
 * Rule pack data only: no case, no user data, so no permission (PV06).
 */
@RestController
class DeadlineController(
    private val service: DeadlineService,
    private val packs: RulePacks,
) {
    @GetMapping("/{country}/{year}/deadlines")
    @NoPermission(EngineAccess.RULE_PACK)
    fun deadlines(
        @PathVariable country: String,
        @PathVariable year: Int,
        @Suppress("UNUSED_PARAMETER") principal: Principal,
    ): DeadlinesResponse = service.deadlines(packs.key(country, year))
}
