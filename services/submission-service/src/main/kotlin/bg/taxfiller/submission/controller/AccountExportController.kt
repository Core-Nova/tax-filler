package bg.taxfiller.submission.controller

import bg.taxfiller.security.Principal
import bg.taxfiller.security.authz.Requires
import bg.taxfiller.security.authz.ResourceTypes
import bg.taxfiller.submission.dto.SubmissionExportDto
import bg.taxfiller.submission.mapper.ExportMapper
import bg.taxfiller.submission.service.PreparationExportService
import jakarta.servlet.http.HttpServletResponse
import org.springframework.web.bind.annotation.GetMapping
import org.springframework.web.bind.annotation.RestController

/** "Export my data" (M14): the caller's prepared returns with links to their PDFs. Never cached. */
@RestController
class AccountExportController(
    private val service: PreparationExportService,
    private val mapper: ExportMapper,
) {
    @GetMapping("/users/me/export")
    @Requires("account.export", resource = ResourceTypes.SELF)
    fun export(
        principal: Principal,
        response: HttpServletResponse,
    ): SubmissionExportDto {
        response.setHeader("Cache-Control", "no-store")
        return mapper.toDto(service.export(principal))
    }
}
