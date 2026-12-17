package bg.taxfiller.filing.controller

import bg.taxfiller.filing.dto.CaseTimelineDto
import bg.taxfiller.filing.dto.RestoreBody
import bg.taxfiller.filing.dto.RestoreResponseDto
import bg.taxfiller.filing.dto.VersionComparisonDto
import bg.taxfiller.filing.mapper.CaseVersionMapper
import bg.taxfiller.filing.model.CaseResources
import bg.taxfiller.filing.service.CaseVersionService
import bg.taxfiller.security.Principal
import bg.taxfiller.security.authz.Requires
import bg.taxfiller.web.ProblemException
import jakarta.servlet.http.HttpServletRequest
import jakarta.servlet.http.HttpServletResponse
import org.springframework.http.HttpStatus
import org.springframework.web.bind.annotation.GetMapping
import org.springframework.web.bind.annotation.PathVariable
import org.springframework.web.bind.annotation.PostMapping
import org.springframework.web.bind.annotation.RequestBody
import org.springframework.web.bind.annotation.RestController
import java.util.UUID

/** History, compare and restore of a case (PV19): the timeline, two versions side by side, an earlier version's answers again. */
@RestController
class CaseVersionController(
    private val service: CaseVersionService,
) {
    @GetMapping("/cases/{id}/history")
    @Requires("case.read", resource = CaseResources.CASE)
    fun history(
        @PathVariable id: UUID,
        principal: Principal,
        response: HttpServletResponse,
    ): CaseTimelineDto {
        response.setHeader("Cache-Control", "no-store")
        return CaseVersionMapper.toDto(service.timeline(id, principal))
    }

    @GetMapping("/cases/{id}/versions/{from}/compare/{to}")
    @Requires("case.read", resource = CaseResources.CASE)
    fun compare(
        @PathVariable id: UUID,
        @PathVariable from: Int,
        @PathVariable to: Int,
        principal: Principal,
        response: HttpServletResponse,
    ): VersionComparisonDto {
        response.setHeader("Cache-Control", "no-store")
        return CaseVersionMapper.toDto(service.compare(id, from, to, principal))
    }

    @PostMapping("/cases/{id}/restore")
    @Requires("case.write", resource = CaseResources.CASE)
    fun restore(
        @PathVariable id: UUID,
        @RequestBody body: RestoreBody,
        principal: Principal,
        request: HttpServletRequest,
    ): RestoreResponseDto {
        val version =
            body.version ?: throw ProblemException(HttpStatus.BAD_REQUEST, "validation_failed", "version is required")
        val expected = request.getHeader("If-Match")?.trim('"')?.toIntOrNull()
        return CaseVersionMapper.toDto(service.restore(id, version, expected, principal))
    }
}
