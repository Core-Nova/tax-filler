package bg.taxfiller.engine.controller

import bg.taxfiller.engine.dto.DeadlinesResponse
import bg.taxfiller.engine.dto.EventTermResponse
import bg.taxfiller.engine.model.EngineAccess
import bg.taxfiller.engine.rules.RulePacks
import bg.taxfiller.engine.service.DeadlineService
import bg.taxfiller.security.Principal
import bg.taxfiller.security.Scopes
import bg.taxfiller.security.authz.NoPermission
import bg.taxfiller.security.authz.ServiceCall
import org.springframework.web.bind.annotation.GetMapping
import org.springframework.web.bind.annotation.PathVariable
import org.springframework.web.bind.annotation.RequestParam
import org.springframework.web.bind.annotation.RestController

/**
 * The deadlines, obligations and penalties of a year's rule pack (AX11), read by work-service and filing-service with the
 * caller's token, and by filing-service's reminder job with its own machine token (scope `deadlines:read`, P06).
 * Rule pack data only: no case, no user data, so no permission (PV06).
 */
@RestController
class DeadlineController(
    private val service: DeadlineService,
    private val packs: RulePacks,
) {
    @GetMapping("/{country}/{year}/deadlines")
    @NoPermission(EngineAccess.RULE_PACK)
    @ServiceCall(scope = Scopes.DEADLINES_READ, people = true)
    fun deadlines(
        @PathVariable country: String,
        @PathVariable year: Int,
        @Suppress("UNUSED_PARAMETER") principal: Principal,
    ): DeadlinesResponse = service.deadlines(packs.key(country, year))

    /** The last day of one event term (TX02) for an event on [date]; [ruleKey] is an entry of the pack's `events`. */
    @GetMapping("/{country}/{year}/deadlines/events/{ruleKey}")
    @NoPermission(EngineAccess.RULE_PACK)
    fun eventTerm(
        @PathVariable country: String,
        @PathVariable year: Int,
        @PathVariable ruleKey: String,
        @RequestParam(required = false) date: String?,
        @Suppress("UNUSED_PARAMETER") principal: Principal,
    ): EventTermResponse = service.eventTerm(packs.key(country, year), ruleKey, date)
}
