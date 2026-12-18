package bg.taxfiller.filing.controller

import bg.taxfiller.filing.dto.AnswerRequest
import bg.taxfiller.filing.dto.CaseResponse
import bg.taxfiller.filing.dto.InterviewResponse
import bg.taxfiller.filing.dto.StoredAnswersResponse
import bg.taxfiller.filing.mapper.InterviewMapper
import bg.taxfiller.filing.model.AnswerInput
import bg.taxfiller.filing.model.CaseResources
import bg.taxfiller.filing.model.TaxCase
import bg.taxfiller.filing.service.InterviewService
import bg.taxfiller.security.Principal
import bg.taxfiller.security.authz.AuthorizedRecord
import bg.taxfiller.security.authz.DecidedInService
import bg.taxfiller.security.authz.Requires
import bg.taxfiller.web.ProblemException
import jakarta.servlet.http.HttpServletRequest
import org.springframework.http.HttpStatus
import org.springframework.web.bind.annotation.GetMapping
import org.springframework.web.bind.annotation.PathVariable
import org.springframework.web.bind.annotation.PutMapping
import org.springframework.web.bind.annotation.RequestBody
import org.springframework.web.bind.annotation.RequestParam
import org.springframework.web.bind.annotation.RestController

/** The caller's cases, one case, and its interview: the next step, the stored answers and answering a question. */
@RestController
class CaseController(
    private val interviews: InterviewService,
) {
    @GetMapping("/cases")
    @DecidedInService("case.read", reason = "a list: each case is decided on its own, a delegate sees its granted years")
    fun list(principal: Principal): List<CaseResponse> = interviews.list(principal).map { CaseResponse.of(it) }

    @GetMapping("/cases/{id}")
    @Requires("case.read", resource = CaseResources.CASE)
    fun get(
        @AuthorizedRecord case: TaxCase,
    ): CaseResponse = CaseResponse.of(case)

    @GetMapping("/cases/{id}/interview")
    @Requires("case.read", resource = CaseResources.CASE)
    fun interview(
        @AuthorizedRecord case: TaxCase,
        principal: Principal,
        request: HttpServletRequest,
        @RequestParam(name = "at", required = false) at: String?,
        @RequestParam(name = "view", required = false) view: String?,
    ): InterviewResponse {
        // an invalid `at` is ignored, as the engine ignores an unknown one
        val step = interviews.interview(case, principal, request.bearer(), at?.takeIf { KEY.matches(it) }, view.takeIf { it == VIEW_BLOCK })
        return InterviewMapper.toResponse(step)
    }

    @GetMapping("/cases/{id}/answers")
    @Requires("case.read", resource = CaseResources.CASE)
    fun answers(
        @AuthorizedRecord case: TaxCase,
        principal: Principal,
    ): StoredAnswersResponse = InterviewMapper.toResponse(case, interviews.answers(case, principal))

    @PutMapping("/cases/{id}/answers/{key}")
    @Requires("case.write", resource = CaseResources.CASE)
    fun answer(
        @AuthorizedRecord case: TaxCase,
        @PathVariable key: String,
        @RequestBody body: AnswerRequest,
        principal: Principal,
        request: HttpServletRequest,
    ): InterviewResponse {
        if (!KEY.matches(key)) throw ProblemException(HttpStatus.BAD_REQUEST, "unknown_question", "Unknown question")
        val input =
            AnswerInput(
                key = key,
                value = body.value,
                expectedVersion = request.getHeader("If-Match")?.trim('"')?.toIntOrNull(),
                view = request.getParameter("view").takeIf { it == VIEW_BLOCK },
            )
        return InterviewMapper.toResponse(interviews.answer(case, input, principal, request.bearer()))
    }

    private fun HttpServletRequest.bearer(): String = getHeader("Authorization").substring(7).trim()

    private companion object {
        const val VIEW_BLOCK = "block"
        val KEY = Regex("^[A-Za-z0-9_]{1,40}$")
    }
}
