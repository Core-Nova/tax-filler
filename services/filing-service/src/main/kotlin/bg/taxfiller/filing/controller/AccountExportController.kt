package bg.taxfiller.filing.controller

import bg.taxfiller.filing.dto.FilingExportDto
import bg.taxfiller.filing.mapper.ExportMapper
import bg.taxfiller.filing.service.AccountExportService
import bg.taxfiller.security.Principal
import bg.taxfiller.security.authz.Requires
import bg.taxfiller.security.authz.ResourceTypes
import jakarta.servlet.http.HttpServletResponse
import org.springframework.web.bind.annotation.GetMapping
import org.springframework.web.bind.annotation.RestController

/** "Export my data" (M14): the caller's cases with everything stored for them. Never cached. */
@RestController
class AccountExportController(
    private val service: AccountExportService,
    private val mapper: ExportMapper,
) {
    @GetMapping("/users/me/export")
    @Requires("account.export", resource = ResourceTypes.SELF)
    fun export(
        principal: Principal,
        response: HttpServletResponse,
    ): FilingExportDto {
        response.setHeader("Cache-Control", "no-store")
        return mapper.toDto(service.export(principal))
    }
}
