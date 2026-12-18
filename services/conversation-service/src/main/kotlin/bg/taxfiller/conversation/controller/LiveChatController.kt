package bg.taxfiller.conversation.controller

import bg.taxfiller.conversation.dto.ChatStateDto
import bg.taxfiller.conversation.mapper.RecordDtoMapper
import bg.taxfiller.conversation.service.ChatStateView
import bg.taxfiller.conversation.service.LiveChatService
import bg.taxfiller.security.Principal
import bg.taxfiller.security.authz.DecidedInService
import org.springframework.web.bind.annotation.GetMapping
import org.springframework.web.bind.annotation.PostMapping
import org.springframework.web.bind.annotation.RequestMapping
import org.springframework.web.bind.annotation.RequestParam
import org.springframework.web.bind.annotation.RestController
import java.util.UUID

/** Live chat (AF15, flag `firm.live_chat`): the caller's unread count and "seen" time, and their read marker. */
@RestController
@RequestMapping("/chat")
class LiveChatController(
    private val mapper: RecordDtoMapper,
    private val chat: LiveChatService,
) {
    @GetMapping("/state")
    @DecidedInService("mail.read", reason = ON_CLIENT)
    fun state(
        principal: Principal,
        @RequestParam client: UUID,
    ): ChatStateDto = dto(chat.state(mapper.caller(principal), client))

    @PostMapping("/read")
    @DecidedInService("mail.read", reason = ON_CLIENT)
    fun read(
        principal: Principal,
        @RequestParam client: UUID,
    ): ChatStateDto = dto(chat.markRead(mapper.caller(principal), client))

    private fun dto(view: ChatStateView) = ChatStateDto(view.threadId, view.unread, view.readByOtherAt, view.lastMessageAt)

    private companion object {
        const val ON_CLIENT =
            "the client group is named in the query: a member needs mail.read on it, a portal contact portal.read on it " +
                "(the chat's own rule, decided in the service)"
    }
}
