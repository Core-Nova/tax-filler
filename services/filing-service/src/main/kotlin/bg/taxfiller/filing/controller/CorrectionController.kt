package bg.taxfiller.filing.controller

import bg.taxfiller.filing.dto.CaseResponse
import bg.taxfiller.filing.dto.CorrectionStateDto
import bg.taxfiller.filing.mapper.CorrectionMapper
import bg.taxfiller.filing.model.CaseResources
import bg.taxfiller.filing.service.CorrectionService
import bg.taxfiller.security.Principal
import bg.taxfiller.security.authz.Requires
import jakarta.servlet.http.HttpServletRequest
import jakarta.servlet.http.HttpServletResponse
import org.springframework.http.HttpStatus
import org.springframework.http.ResponseEntity
import org.springframework.web.bind.annotation.GetMapping
import org.springframework.web.bind.annotation.PathVariable
import org.springframework.web.bind.annotation.PostMapping
import org.springframework.web.bind.annotation.RestController
import java.util.UUID

/** Corrective returns (PV20): start the correction of a filed return, and read the correction side of any case. */
@RestController
class CorrectionController(
    private val service: CorrectionService,
) {
    /** A status-like act on the filed case: decided on `case.status`, so the data lock of the filed case does not apply. */
    @PostMapping("/cases/{id}/corrections")
    @Requires("filing.prepare", resource = CaseResources.CASE_STATUS)
    fun start(
        @PathVariable id: UUID,
        principal: Principal,
    ): ResponseEntity<CaseResponse> = ResponseEntity.status(HttpStatus.CREATED).body(CaseResponse.of(service.start(id, principal)))

    @GetMapping("/cases/{id}/correction")
    @Requires("case.read", resource = CaseResources.CASE)
    fun state(
        @PathVariable id: UUID,
        principal: Principal,
        request: HttpServletRequest,
        response: HttpServletResponse,
    ): CorrectionStateDto {
        response.setHeader("Cache-Control", "no-store")
        val bearer = request.getHeader("Authorization").substring(BEARER_PREFIX).trim()
        return CorrectionMapper.toDto(service.state(id, principal, bearer))
    }

    private companion object {
        const val BEARER_PREFIX = 7
    }
}
