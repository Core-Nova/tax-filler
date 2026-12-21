package bg.taxfiller.filing.controller

import bg.taxfiller.filing.dto.BlockProgressResponse
import bg.taxfiller.filing.dto.CaseResponse
import bg.taxfiller.filing.dto.FirmClientCaseRequest
import bg.taxfiller.filing.dto.PaidNoteRequest
import bg.taxfiller.filing.dto.ProgressResponse
import bg.taxfiller.filing.dto.SummaryResponse
import bg.taxfiller.filing.model.CaseProgress
import bg.taxfiller.filing.model.CaseResources
import bg.taxfiller.filing.model.FirmClientCase
import bg.taxfiller.filing.model.TaxCase
import bg.taxfiller.filing.service.FirmClientCaseService
import bg.taxfiller.filing.service.QuestionnaireService
import bg.taxfiller.filing.service.ReturnSummaryService
import bg.taxfiller.security.Principal
import bg.taxfiller.security.authz.AuthorizedRecord
import bg.taxfiller.security.authz.DecidedInService
import bg.taxfiller.security.authz.Requires
import bg.taxfiller.web.ProblemException
import jakarta.servlet.http.HttpServletRequest
import org.springframework.http.HttpStatus
import org.springframework.http.ResponseEntity
import org.springframework.web.bind.annotation.GetMapping
import org.springframework.web.bind.annotation.PostMapping
import org.springframework.web.bind.annotation.RequestBody
import org.springframework.web.bind.annotation.RestController

/**
 * The questionnaire of a firm's client (AF57, flag `portal.questionnaire`) and the plain summary of her return (AF60,
 * flag `portal.return_summary`): opening her case for the firm, its progress, her submit, the summary and her paid note.
 * Every route is 404 while its flag is off for the taxpayer.
 */
@RestController
class QuestionnaireController(
    private val firmCases: FirmClientCaseService,
    private val questionnaire: QuestionnaireService,
    private val summaries: ReturnSummaryService,
) {
    /** Her own case for the firm, in person; decided in the service (`case.manage` on her account, as `POST /cases`). */
    @PostMapping("/cases/firm-client")
    @DecidedInService("case.manage", reason = "the taxpayer in person on her own account, as for POST /cases: decided in the service")
    fun create(
        @RequestBody body: FirmClientCaseRequest,
        principal: Principal,
        request: HttpServletRequest,
    ): ResponseEntity<CaseResponse> {
        val case = firmCases.open(principal, body.toModel(), request.bearer())
        return ResponseEntity.status(HttpStatus.CREATED).body(CaseResponse.of(case))
    }

    @GetMapping("/cases/{id}/progress")
    @Requires("case.read", resource = CaseResources.CASE)
    fun progress(
        @AuthorizedRecord case: TaxCase,
        request: HttpServletRequest,
    ): ProgressResponse = questionnaire.progress(case, request.bearer()).toResponse()

    /** In person (`case.manage`, never a delegate); the status machine is not involved, so no data lock is applied here. */
    @PostMapping("/cases/{id}/submit")
    @Requires("case.manage", resource = CaseResources.CASE_STATUS)
    fun submit(
        @AuthorizedRecord case: TaxCase,
        principal: Principal,
        request: HttpServletRequest,
    ): ResponseEntity<Void> {
        questionnaire.submit(case, principal, request.bearer())
        return ResponseEntity.noContent().build()
    }

    @GetMapping("/cases/{id}/summary")
    @Requires("case.read", resource = CaseResources.CASE)
    fun summary(
        @AuthorizedRecord case: TaxCase,
        principal: Principal,
    ): SummaryResponse = summaries.summary(case, principal)

    /** Her own note, in person; also on a filed return (a status-type resource: the data lock does not apply). */
    @PostMapping("/cases/{id}/paid-note")
    @Requires("case.manage", resource = CaseResources.CASE_STATUS)
    fun paidNote(
        @AuthorizedRecord case: TaxCase,
        @RequestBody body: PaidNoteRequest,
        principal: Principal,
    ): ResponseEntity<Void> {
        summaries.paidNote(case, principal, body.paidOn)
        return ResponseEntity.noContent().build()
    }

    private fun CaseProgress.toResponse() =
        ProgressResponse(
            blocks = blocks.map { BlockProgressResponse(it.key, it.title, it.state) },
            answered = answered,
            total = total,
            complete = complete,
            submittedAt = submittedAt,
            locked = lockReason != null,
            lockReason = lockReason?.wire,
        )

    /** All four fields, the country as two letters (upper-cased): else 400 `validation_failed`. */
    private fun FirmClientCaseRequest.toModel(): FirmClientCase {
        val code = country?.uppercase()?.takeIf { COUNTRY.matches(it) }
        val year = taxYear
        if (code == null || year == null) throw invalid()
        val firm = firmId ?: throw invalid()
        return FirmClientCase(code, year, firm, clientId ?: throw invalid())
    }

    private fun invalid() =
        ProblemException(HttpStatus.BAD_REQUEST, "validation_failed", "taxYear, country, firmId and clientId are required")

    private fun HttpServletRequest.bearer(): String = getHeader("Authorization").substring(7).trim()

    private companion object {
        val COUNTRY = Regex("[A-Z]{2}")
    }
}
