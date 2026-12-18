package bg.taxfiller.conversation.controller

import bg.taxfiller.conversation.dto.AwayNotice
import bg.taxfiller.conversation.dto.ConversationHandBackResponse
import bg.taxfiller.conversation.mapper.RecordDtoMapper
import bg.taxfiller.conversation.service.AbsenceCoverService
import bg.taxfiller.security.Principal
import bg.taxfiller.security.authz.DecidedInService
import bg.taxfiller.security.authz.Requires
import bg.taxfiller.security.authz.ResourceTypes
import org.springframework.web.bind.annotation.GetMapping
import org.springframework.web.bind.annotation.RequestMapping
import org.springframework.web.bind.annotation.RequestParam
import org.springframework.web.bind.annotation.RestController
import java.util.UUID

/** Absence cover (AF05, flag `firm.absence_cover`): the client's away notice and the returning member's hand-back. */
@RestController
@RequestMapping
class AbsenceCoverController(
    private val mapper: RecordDtoMapper,
    private val cover: AbsenceCoverService,
) {
    @GetMapping("/away")
    @DecidedInService("mail.read", reason = ON_CLIENT)
    fun away(
        principal: Principal,
        @RequestParam client: UUID,
    ): AwayNotice = cover.awayFor(mapper.caller(principal), client)

    @GetMapping("/hand-back")
    @Requires("mail.read", resource = ResourceTypes.ACTIVE_FIRM)
    fun handBack(principal: Principal): ConversationHandBackResponse = cover.handBack(mapper.caller(principal))

    private companion object {
        const val ON_CLIENT =
            "the client group is named in the query: a member needs mail.read on it, a portal contact portal.read on it " +
                "(the chat's own rule, decided in the service)"
    }
}
