package bg.taxfiller.notification.controller

import bg.taxfiller.notification.dto.NotificationExportDto
import bg.taxfiller.notification.mapper.MessageExportMapper
import bg.taxfiller.notification.service.MessageLogExportService
import bg.taxfiller.notification.service.PreferenceExportService
import bg.taxfiller.security.Principal
import bg.taxfiller.security.authz.Requires
import bg.taxfiller.security.authz.ResourceTypes
import jakarta.servlet.http.HttpServletResponse
import org.springframework.web.bind.annotation.GetMapping
import org.springframework.web.bind.annotation.RestController

/** "Export my data" (M14): the message log and the preferences of the caller. Never cached. */
@RestController
class AccountExportController(
    private val service: MessageLogExportService,
    private val preferences: PreferenceExportService,
    private val mapper: MessageExportMapper,
) {
    @GetMapping("/users/me/export")
    @Requires("account.export", resource = ResourceTypes.SELF)
    fun export(
        principal: Principal,
        response: HttpServletResponse,
    ): NotificationExportDto {
        response.setHeader("Cache-Control", "no-store")
        return mapper.toDto(service.export(principal), preferences.export(principal))
    }
}
