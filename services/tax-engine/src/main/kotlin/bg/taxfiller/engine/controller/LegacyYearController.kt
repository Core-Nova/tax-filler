package bg.taxfiller.engine.controller

import bg.taxfiller.engine.DocumentFields
import bg.taxfiller.engine.DocumentsController
import bg.taxfiller.engine.InterviewController
import bg.taxfiller.engine.InterviewStep
import bg.taxfiller.engine.NextRequest
import bg.taxfiller.engine.PackPaths
import bg.taxfiller.engine.RequiredDocuments
import bg.taxfiller.engine.RequiredDocumentsRequest
import bg.taxfiller.engine.RulePackResponse
import bg.taxfiller.engine.ValidateRequest
import bg.taxfiller.engine.ValidateResponse
import bg.taxfiller.engine.dto.DeadlinesResponse
import bg.taxfiller.engine.dto.MissingResponse
import bg.taxfiller.engine.dto.ValidationResponse
import bg.taxfiller.engine.model.CaseInput
import bg.taxfiller.engine.model.EngineAccess
import bg.taxfiller.security.Principal
import bg.taxfiller.security.authz.NoPermission
import bg.taxfiller.web.versioning.DeprecatedEndpoint
import org.springframework.web.bind.annotation.GetMapping
import org.springframework.web.bind.annotation.PathVariable
import org.springframework.web.bind.annotation.PostMapping
import org.springframework.web.bind.annotation.RequestBody
import org.springframework.web.bind.annotation.RestController

/**
 * The year-only API (`/v1/{year}/...`) as it was before CY05: a deprecated alias of `/v1/BG/{year}/...` for 90 days.
 * Every answer is the jurisdiction path's answer for the default country, plus `Deprecation` and `Sunset` headers
 * (libs/web [DeprecatedEndpoint]). Remove this class after the sunset; nothing in the repository calls it any more.
 */
@RestController
@DeprecatedEndpoint(since = LegacyYearController.SINCE, sunset = LegacyYearController.SUNSET)
class LegacyYearController(
    private val interview: InterviewController,
    private val documents: DocumentsController,
    private val computation: ComputationController,
    private val deadlines: DeadlineController,
) {
    @PostMapping("/{year}/interview/next")
    @NoPermission(EngineAccess.STATELESS)
    fun next(
        @PathVariable year: Int,
        @RequestBody body: NextRequest,
        principal: Principal,
    ): InterviewStep = interview.next(BG, year, body, principal)

    @PostMapping("/{year}/interview/validate")
    @NoPermission(EngineAccess.STATELESS)
    fun validateAnswer(
        @PathVariable year: Int,
        @RequestBody body: ValidateRequest,
        principal: Principal,
    ): ValidateResponse = interview.validate(BG, year, body, principal)

    @GetMapping("/{year}/questions")
    @NoPermission(EngineAccess.RULE_PACK)
    fun questions(
        @PathVariable year: Int,
        principal: Principal,
    ): RulePackResponse = interview.questions(BG, year, principal)

    @PostMapping("/{year}/documents/required")
    @NoPermission(EngineAccess.STATELESS)
    fun required(
        @PathVariable year: Int,
        @RequestBody body: RequiredDocumentsRequest,
        principal: Principal,
    ): RequiredDocuments = documents.required(BG, year, body, principal)

    @GetMapping("/{year}/documents/fields/{docType}")
    @NoPermission(EngineAccess.RULE_PACK)
    fun fields(
        @PathVariable year: Int,
        @PathVariable docType: String,
        principal: Principal,
    ): DocumentFields = documents.fields(BG, year, docType, principal)

    @PostMapping("/{year}/compute")
    @NoPermission(EngineAccess.STATELESS)
    fun compute(
        @PathVariable year: Int,
        @RequestBody body: CaseInput,
        principal: Principal,
    ): Any = computation.compute(BG, year, body, principal)

    @PostMapping("/{year}/validate")
    @NoPermission(EngineAccess.STATELESS)
    fun validate(
        @PathVariable year: Int,
        @RequestBody body: CaseInput,
        principal: Principal,
    ): ValidationResponse = computation.validate(BG, year, body, principal)

    @PostMapping("/{year}/missing")
    @NoPermission(EngineAccess.STATELESS)
    fun missing(
        @PathVariable year: Int,
        @RequestBody body: CaseInput,
        principal: Principal,
    ): MissingResponse = computation.missing(BG, year, body, principal)

    @GetMapping("/{year}/deadlines")
    @NoPermission(EngineAccess.RULE_PACK)
    fun deadlines(
        @PathVariable year: Int,
        principal: Principal,
    ): DeadlinesResponse = deadlines.deadlines(BG, year, principal)

    /** The deprecation dates (ISO); the sunset is 90 days after the jurisdiction paths were introduced. */
    companion object {
        const val SINCE = "2026-12-17"
        const val SUNSET = "2027-03-17"
        private const val BG = PackPaths.DEFAULT_COUNTRY
    }
}
