package bg.taxfiller.conversation.controller

import bg.taxfiller.conversation.dto.InboxSettingsBody
import bg.taxfiller.conversation.mapper.RecordDtoMapper
import bg.taxfiller.conversation.service.InboxToolsService
import bg.taxfiller.security.Principal
import bg.taxfiller.security.authz.Requires
import bg.taxfiller.security.authz.ResourceTypes
import jakarta.validation.Valid
import org.springframework.web.bind.annotation.GetMapping
import org.springframework.web.bind.annotation.PutMapping
import org.springframework.web.bind.annotation.RequestBody
import org.springframework.web.bind.annotation.RequestMapping
import org.springframework.web.bind.annotation.RestController

/**
 * The firm's inbox settings (AF37, flag `firm.inbox_tools`; 404 while it is off, which is also how the app learns the
 * tools are off): every member reads them, `firm.manage` sets the first-reply hours.
 */
@RestController
@RequestMapping("/inbox/settings")
class InboxSettingsController(
    private val mapper: RecordDtoMapper,
    private val inbox: InboxToolsService,
) {
    @GetMapping
    @Requires("firm.read", resource = ResourceTypes.ACTIVE_FIRM)
    fun get(principal: Principal): InboxSettingsBody = InboxSettingsBody(inbox.settings(mapper.caller(principal)).firstReplyHours)

    @PutMapping
    @Requires("firm.manage", resource = ResourceTypes.ACTIVE_FIRM)
    fun put(
        principal: Principal,
        @Valid @RequestBody body: InboxSettingsBody,
    ): InboxSettingsBody = InboxSettingsBody(inbox.saveSettings(mapper.caller(principal), body.firstReplyHours).firstReplyHours)
}
