package bg.taxfiller.conversation.controller

import bg.taxfiller.conversation.dto.MailData
import bg.taxfiller.conversation.dto.MailListParams
import bg.taxfiller.conversation.dto.SendInput
import bg.taxfiller.conversation.dto.TransitionRequest
import bg.taxfiller.conversation.mapper.PageParams
import bg.taxfiller.conversation.model.MailKind
import bg.taxfiller.conversation.model.RecordFilters
import bg.taxfiller.conversation.service.MailSendService
import bg.taxfiller.conversation.service.MailService
import bg.taxfiller.records.HistoryPage
import bg.taxfiller.records.MergePatch
import bg.taxfiller.records.RecordEnvelope
import bg.taxfiller.records.RecordPage
import bg.taxfiller.security.Principal
import bg.taxfiller.security.authz.Requires
import bg.taxfiller.security.authz.ResourceTypes
import com.fasterxml.jackson.databind.JsonNode
import jakarta.servlet.http.HttpServletRequest
import jakarta.validation.Valid
import org.springframework.http.HttpHeaders
import org.springframework.http.ResponseEntity
import org.springframework.web.bind.annotation.DeleteMapping
import org.springframework.web.bind.annotation.GetMapping
import org.springframework.web.bind.annotation.PatchMapping
import org.springframework.web.bind.annotation.PathVariable
import org.springframework.web.bind.annotation.PostMapping
import org.springframework.web.bind.annotation.RequestBody
import org.springframework.web.bind.annotation.RequestHeader
import org.springframework.web.bind.annotation.RequestMapping
import org.springframework.web.bind.annotation.RequestParam
import org.springframework.web.bind.annotation.RestController
import java.util.UUID

/**
 * The firm's e-mail to its clients (`/v1/mail`): list, create (optionally from a template), read, edit and delete while
 * not sent, `send` (now or at a time), the provider's moves and history. Reading needs `mail.read`, everything else
 * `mail.send`.
 */
@RestController
@RequestMapping("/mail")
class MailController(
    private val records: RecordEndpoints,
    private val mail: MailService,
    private val sending: MailSendService,
) {
    @GetMapping
    @Requires("mail.read", resource = ResourceTypes.ACTIVE_FIRM)
    fun list(
        principal: Principal,
        params: MailListParams,
    ): RecordPage<MailData> {
        val filters = RecordFilters(client = params.client, entity = params.entity, assignee = params.assignee?.toString())
        val query = records.mapper.query(params.status, filters, PageParams(params.q, params.sort, params.limit, params.cursor))
        return records.mapper.page(mail.list(records.mapper.caller(principal), query), MailData::class.java)
    }

    @PostMapping
    @Requires("mail.send", resource = ResourceTypes.ACTIVE_FIRM)
    fun create(
        principal: Principal,
        request: HttpServletRequest,
        @RequestHeader("Idempotency-Key", required = false) idempotencyKey: String?,
        @Valid @RequestBody body: MailData,
    ): ResponseEntity<RecordEnvelope<MailData>> =
        records.create(MailKind, principal, idempotencyKey, body) { caller, command -> mail.create(caller, command, bearer(request)) }

    @GetMapping("/{id}")
    @Requires("mail.read", resource = "mail")
    fun get(
        principal: Principal,
        @PathVariable id: UUID,
    ): ResponseEntity<RecordEnvelope<MailData>> = records.get(Target(MailKind, principal, id), MailData::class.java)

    @PatchMapping("/{id}", consumes = [MergePatch.MEDIA_TYPE, "application/json"])
    @Requires("mail.send", resource = "mail")
    fun edit(
        principal: Principal,
        @PathVariable id: UUID,
        @RequestHeader("If-Match", required = false) ifMatch: String?,
        @RequestBody patch: JsonNode,
    ): ResponseEntity<RecordEnvelope<MailData>> = records.edit(Target(MailKind, principal, id), ifMatch, patch, MailData::class.java)

    @DeleteMapping("/{id}")
    @Requires("mail.send", resource = "mail")
    fun delete(
        principal: Principal,
        @PathVariable id: UUID,
        @RequestHeader("If-Match", required = false) ifMatch: String?,
    ): ResponseEntity<Void> = records.delete(Target(MailKind, principal, id), ifMatch)

    @PostMapping("/{id}/transitions")
    @Requires("mail.send", resource = "mail")
    fun move(
        principal: Principal,
        @PathVariable id: UUID,
        @RequestHeader("If-Match", required = false) ifMatch: String?,
        @Valid @RequestBody body: TransitionRequest,
    ): ResponseEntity<RecordEnvelope<MailData>> = records.move(Target(MailKind, principal, id), ifMatch, body, MailData::class.java)

    @GetMapping("/{id}/history")
    @Requires("mail.read", resource = "mail")
    fun history(
        principal: Principal,
        @PathVariable id: UUID,
        @RequestParam(required = false) limit: Int?,
        @RequestParam(required = false) cursor: String?,
    ): HistoryPage = records.history(Target(MailKind, principal, id), limit, cursor)

    @PostMapping("/{id}/send")
    @Requires("mail.send", resource = "mail")
    fun send(
        principal: Principal,
        @PathVariable id: UUID,
        @RequestHeader("If-Match", required = false) ifMatch: String?,
        @Valid @RequestBody body: SendInput,
    ): ResponseEntity<RecordEnvelope<MailData>> =
        records.ok(sending.send(records.mapper.caller(principal), id, ifMatch, body.sendAt), MailData::class.java)

    private fun bearer(request: HttpServletRequest): String? =
        request.getHeader(HttpHeaders.AUTHORIZATION)?.takeIf { it.startsWith(BEARER) }?.removePrefix(BEARER)

    private companion object {
        const val BEARER = "Bearer "
    }
}
