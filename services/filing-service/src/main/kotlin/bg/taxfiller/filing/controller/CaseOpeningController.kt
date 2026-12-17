package bg.taxfiller.filing.controller

import bg.taxfiller.filing.CaseResponse
import bg.taxfiller.filing.CreateCaseRequest
import bg.taxfiller.filing.service.CaseOpeningService
import bg.taxfiller.security.Principal
import bg.taxfiller.security.authz.Requires
import bg.taxfiller.security.authz.ResourceTypes
import jakarta.servlet.http.HttpServletRequest
import org.springframework.http.ResponseEntity
import org.springframework.web.bind.annotation.PostMapping
import org.springframework.web.bind.annotation.RequestBody
import org.springframework.web.bind.annotation.RestController
import java.util.UUID

/** `POST /cases`: opening (or getting) the taxpayer's case in a jurisdiction of the pack registry (CY09). */
@RestController
class CaseOpeningController(
    private val opening: CaseOpeningService,
) {
    /**
     * Opening a case is the taxpayer's own act (`case.manage` is in-person): a delegate is refused. The jurisdiction is
     * checked against tax-engine's registry and a new case pinned to its pack version ([CaseOpeningService]).
     */
    @PostMapping("/cases")
    @Requires("case.manage", resource = ResourceTypes.SELF)
    fun create(
        @RequestBody body: CreateCaseRequest,
        principal: Principal,
        request: HttpServletRequest,
    ): ResponseEntity<CaseResponse> {
        val case = opening.open(UUID.fromString(principal.subject), body.country, body.taxYear, request.bearer())
        return ResponseEntity.ok(CaseResponse.of(case))
    }

    private fun HttpServletRequest.bearer(): String = getHeader("Authorization").substring(7).trim()
}
