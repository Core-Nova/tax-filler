package bg.taxfiller.admin.controller

import bg.taxfiller.admin.dto.SupportRequestListDto
import bg.taxfiller.admin.mapper.HelpSupportDtoMapper
import bg.taxfiller.admin.service.SupportRequestService
import bg.taxfiller.security.Principal
import bg.taxfiller.security.authz.Requires
import bg.taxfiller.security.authz.ResourceTypes
import jakarta.servlet.http.HttpServletResponse
import org.springframework.web.bind.annotation.GetMapping
import org.springframework.web.bind.annotation.RestController

/**
 * "Export my data" (M14, V49): the caller's support requests with the answers sent to them, in the shape they already see
 * in the app (never who answered). Not behind `support.help_center`: stored messages are the person's whether the help
 * screens are shown or not. Never cached.
 */
@RestController
class AccountExportController(
    private val requests: SupportRequestService,
    private val mapper: HelpSupportDtoMapper,
) {
    @GetMapping("/users/me/export")
    @Requires("account.export", resource = ResourceTypes.SELF)
    fun export(
        principal: Principal,
        response: HttpServletResponse,
    ): SupportRequestListDto {
        response.setHeader("Cache-Control", "no-store")
        return SupportRequestListDto(requests.export(principal).map(mapper::toOwnerDto))
    }
}
