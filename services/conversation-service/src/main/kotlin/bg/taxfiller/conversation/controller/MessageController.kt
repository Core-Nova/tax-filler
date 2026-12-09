package bg.taxfiller.conversation.controller

import bg.taxfiller.conversation.dto.MessageData
import bg.taxfiller.conversation.dto.MessageListParams
import bg.taxfiller.conversation.dto.TransitionRequest
import bg.taxfiller.conversation.model.MessageKind
import bg.taxfiller.conversation.model.RecordQuery
import bg.taxfiller.conversation.service.MessageSelection
import bg.taxfiller.conversation.service.MessageService
import bg.taxfiller.records.RecordEnvelope
import bg.taxfiller.records.RecordPage
import bg.taxfiller.security.Principal
import bg.taxfiller.security.authz.DecidedInService
import bg.taxfiller.security.authz.Requires
import jakarta.validation.Valid
import org.springframework.http.ResponseEntity
import org.springframework.web.bind.annotation.GetMapping
import org.springframework.web.bind.annotation.PathVariable
import org.springframework.web.bind.annotation.PostMapping
import org.springframework.web.bind.annotation.RequestBody
import org.springframework.web.bind.annotation.RequestHeader
import org.springframework.web.bind.annotation.RequestMapping
import org.springframework.web.bind.annotation.RestController
import java.util.UUID

/**
 * Messages (`/v1/messages`): a thread's messages or a client's chat, a chat message (a member to the client, or a
 * portal contact to the firm), one message, and its read state. E-mail is written through `/v1/mail` (slice C).
 */
@RestController
@RequestMapping("/messages")
class MessageController(
    private val records: RecordEndpoints,
    private val messages: MessageService,
) {
    @GetMapping
    @DecidedInService("mail.read", reason = THREAD_IN_QUERY)
    fun list(
        principal: Principal,
        params: MessageListParams,
    ): RecordPage<MessageData> {
        val selection = MessageSelection(params.thread, params.client, params.limit ?: RecordQuery.DEFAULT_LIMIT, params.cursor)
        return records.mapper.page(messages.list(records.mapper.caller(principal), selection), MessageData::class.java)
    }

    @PostMapping
    @DecidedInService("mail.send", reason = THREAD_IN_BODY)
    fun send(
        principal: Principal,
        @RequestHeader("Idempotency-Key", required = false) idempotencyKey: String?,
        @Valid @RequestBody body: MessageData,
    ): ResponseEntity<RecordEnvelope<MessageData>> = records.create(MessageKind, principal, idempotencyKey, body, messages::post)

    @GetMapping("/{id}")
    @Requires("mail.read", resource = "message")
    fun get(
        principal: Principal,
        @PathVariable id: UUID,
    ): ResponseEntity<RecordEnvelope<MessageData>> = records.get(Target(MessageKind, principal, id), MessageData::class.java)

    @PostMapping("/{id}/transitions")
    @Requires("mail.read", resource = "message")
    fun move(
        principal: Principal,
        @PathVariable id: UUID,
        @RequestHeader("If-Match", required = false) ifMatch: String?,
        @Valid @RequestBody body: TransitionRequest,
    ): ResponseEntity<RecordEnvelope<MessageData>> =
        records.move(Target(MessageKind, principal, id), ifMatch, body, MessageData::class.java)

    private companion object {
        const val THREAD_IN_QUERY =
            "the thread (or the client's chat) is named in the query: a member needs mail.read on it, a portal contact portal.read on its client"
        const val THREAD_IN_BODY =
            "the thread (or the client's chat) is named in the body: a member needs mail.send on it, a portal contact portal.message on its client"
    }
}
