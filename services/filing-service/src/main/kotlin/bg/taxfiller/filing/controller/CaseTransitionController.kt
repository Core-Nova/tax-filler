package bg.taxfiller.filing.controller

import bg.taxfiller.filing.CaseResponse
import bg.taxfiller.filing.TaxCase
import bg.taxfiller.filing.dto.TransitionRequest
import bg.taxfiller.filing.model.CaseResources
import bg.taxfiller.filing.service.CaseStatusService
import bg.taxfiller.security.Principal
import bg.taxfiller.security.authz.Requires
import jakarta.servlet.http.HttpServletRequest
import org.springframework.web.bind.annotation.PathVariable
import org.springframework.web.bind.annotation.PostMapping
import org.springframework.web.bind.annotation.RequestBody
import org.springframework.web.bind.annotation.RequestHeader
import org.springframework.web.bind.annotation.RestController
import java.util.UUID

/** Status changes on request: `ready_for_review`, `prepared`, `abandoned` (the rest of the machine has no endpoint yet). */
@RestController
class CaseTransitionController(
    private val statuses: CaseStatusService,
) {
    @PostMapping("/cases/{id}/transitions")
    @Requires("case.write", resource = CaseResources.CASE_STATUS)
    fun transition(
        @PathVariable id: UUID,
        @RequestBody body: TransitionRequest,
        @RequestHeader(name = "If-Match", required = false) ifMatch: String?,
        principal: Principal,
        request: HttpServletRequest,
    ): CaseResponse {
        val bearer = request.getHeader("Authorization").substring(7).trim()
        return statuses.transition(id, body.to, ifMatch?.trim('"')?.toIntOrNull(), principal, bearer).toResponse()
    }

    private fun TaxCase.toResponse() = CaseResponse.of(this)
}
