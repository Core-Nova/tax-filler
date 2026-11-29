package bg.taxfiller.filing.controller

import bg.taxfiller.filing.dto.ComputationResponse
import bg.taxfiller.filing.dto.MissingResponse
import bg.taxfiller.filing.mapper.DetailsDtoMapper
import bg.taxfiller.filing.model.CaseResources
import bg.taxfiller.filing.service.ComputationService
import bg.taxfiller.filing.service.MissingService
import bg.taxfiller.security.Principal
import bg.taxfiller.security.authz.Requires
import jakarta.servlet.http.HttpServletRequest
import org.springframework.web.bind.annotation.GetMapping
import org.springframework.web.bind.annotation.PathVariable
import org.springframework.web.bind.annotation.RestController
import java.util.UUID

/** The case's computation and what is still missing to finish it. */
@RestController
class ComputationController(
    private val computations: ComputationService,
    private val missing: MissingService,
    private val mapper: DetailsDtoMapper,
) {
    @GetMapping("/cases/{id}/computation")
    @Requires("case.read", resource = CaseResources.CASE)
    fun computation(
        @PathVariable id: UUID,
        principal: Principal,
        request: HttpServletRequest,
    ): ComputationResponse = mapper.toResponse(computations.latest(id, principal, request.bearer()))

    @GetMapping("/cases/{id}/missing")
    @Requires("case.read", resource = CaseResources.CASE)
    fun missing(
        @PathVariable id: UUID,
        principal: Principal,
        request: HttpServletRequest,
    ): MissingResponse = mapper.toResponse(missing.forCase(id, principal, request.bearer()))

    private fun HttpServletRequest.bearer(): String = getHeader("Authorization").substring(7).trim()
}
