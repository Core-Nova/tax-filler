package bg.taxfiller.identity.controller

import bg.taxfiller.identity.dto.AccountExportDto
import bg.taxfiller.identity.mapper.AdminMapper
import bg.taxfiller.identity.mapper.ExportMapper
import bg.taxfiller.identity.service.AccountExportService
import bg.taxfiller.security.authz.Requires
import bg.taxfiller.security.authz.ResourceTypes
import jakarta.servlet.http.HttpServletResponse
import org.springframework.security.core.annotation.AuthenticationPrincipal
import org.springframework.security.oauth2.jwt.Jwt
import org.springframework.web.bind.annotation.GetMapping
import org.springframework.web.bind.annotation.RestController

/** "Export my data" (M14): the account's own data. The owner's token only; a delegated token is refused with 403. */
@RestController
class AccountExportController(
    private val service: AccountExportService,
    private val admin: AdminMapper,
    private val mapper: ExportMapper,
) {
    @GetMapping("/users/me/export")
    @Requires("account.export", resource = ResourceTypes.SELF)
    fun export(
        @AuthenticationPrincipal jwt: Jwt,
        response: HttpServletResponse,
    ): AccountExportDto {
        response.setHeader("Cache-Control", "no-store")
        return mapper.toDto(service.export(admin.self(jwt)))
    }
}
