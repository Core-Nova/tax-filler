package bg.taxfiller.engine.controller

import bg.taxfiller.engine.dto.NextRequest
import bg.taxfiller.engine.dto.RulePackResponse
import bg.taxfiller.engine.dto.ValidateRequest
import bg.taxfiller.engine.dto.ValidateResponse
import bg.taxfiller.engine.model.EngineAccess
import bg.taxfiller.engine.rules.InterviewStep
import bg.taxfiller.engine.rules.RulePacks
import bg.taxfiller.engine.service.InterviewService
import bg.taxfiller.security.Principal
import bg.taxfiller.security.authz.NoPermission
import org.springframework.web.bind.annotation.GetMapping
import org.springframework.web.bind.annotation.PathVariable
import org.springframework.web.bind.annotation.PostMapping
import org.springframework.web.bind.annotation.RequestBody
import org.springframework.web.bind.annotation.RestController

/**
 * Stateless: every call carries the answers it needs. A valid token is required, but no call
 * here reads or stores anyone's data, so there is no ownership to check. The path names the jurisdiction
 * (`/v1/{country}/{year}/...`, CY05); the year-only paths are the deprecated alias in `LegacyYearController`.
 */
@RestController
class InterviewController(
    private val service: InterviewService,
    private val packs: RulePacks,
) {
    @PostMapping("/{country}/{year}/interview/next")
    @NoPermission(EngineAccess.STATELESS)
    fun next(
        @PathVariable country: String,
        @PathVariable year: Int,
        @RequestBody body: NextRequest,
        @Suppress("UNUSED_PARAMETER") principal: Principal,
    ): InterviewStep = service.next(packs.key(country, year), body)

    @PostMapping("/{country}/{year}/interview/validate")
    @NoPermission(EngineAccess.STATELESS)
    fun validate(
        @PathVariable country: String,
        @PathVariable year: Int,
        @RequestBody body: ValidateRequest,
        @Suppress("UNUSED_PARAMETER") principal: Principal,
    ): ValidateResponse = service.validate(packs.key(country, year), body)

    @GetMapping("/{country}/{year}/questions")
    @NoPermission(EngineAccess.RULE_PACK)
    fun questions(
        @PathVariable country: String,
        @PathVariable year: Int,
        @Suppress("UNUSED_PARAMETER") principal: Principal,
    ): RulePackResponse = service.questions(packs.key(country, year))
}
