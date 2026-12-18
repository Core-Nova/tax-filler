package bg.taxfiller.filing.controller

import bg.taxfiller.filing.dto.CaseResponse
import bg.taxfiller.filing.dto.CreateCaseRequest
import bg.taxfiller.filing.service.CaseOpeningService
import bg.taxfiller.security.Principal
import bg.taxfiller.security.authz.DecidedInService
import jakarta.servlet.http.HttpServletRequest
import org.springframework.http.ResponseEntity
import org.springframework.web.bind.annotation.PostMapping
import org.springframework.web.bind.annotation.RequestBody
import org.springframework.web.bind.annotation.RestController

/** `POST /cases`: opening (or getting) the taxpayer's case in a jurisdiction of the pack registry (CY09). */
@RestController
class CaseOpeningController(
    private val opening: CaseOpeningService,
) {
    /**
     * Opening a case is the taxpayer's own act (`case.manage` is in-person): a delegate is refused. With flag
     * `accountant.taxpayer_access`, the custodian of a managed taxpayer may open one too (`case.create`, slots, AC06).
     * Decided in [bg.taxfiller.filing.service.CaseOpeningAccess]. The jurisdiction is checked against tax-engine's
     * registry and a new case pinned to its pack version ([CaseOpeningService]).
     */
    @PostMapping("/cases")
    @DecidedInService(
        "case.manage",
        "case.create",
        reason = "the taxpayer in person, or a managed taxpayer's custodian with the workspace's slots: decided in the service",
    )
    fun create(
        @RequestBody body: CreateCaseRequest,
        principal: Principal,
        request: HttpServletRequest,
    ): ResponseEntity<CaseResponse> {
        val case = opening.open(principal, body.country, body.taxYear, request.bearer())
        return ResponseEntity.ok(CaseResponse.of(case))
    }

    private fun HttpServletRequest.bearer(): String = getHeader("Authorization").substring(7).trim()
}
