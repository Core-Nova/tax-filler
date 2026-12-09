package bg.taxfiller.conversation.controller

import bg.taxfiller.conversation.dto.MailboxData
import bg.taxfiller.conversation.dto.MailboxListParams
import bg.taxfiller.conversation.dto.TransitionRequest
import bg.taxfiller.conversation.mapper.PageParams
import bg.taxfiller.conversation.model.MailboxKind
import bg.taxfiller.conversation.model.RecordFilters
import bg.taxfiller.conversation.service.MailboxService
import bg.taxfiller.records.HistoryPage
import bg.taxfiller.records.MergePatch
import bg.taxfiller.records.RecordEnvelope
import bg.taxfiller.records.RecordPage
import bg.taxfiller.security.Principal
import bg.taxfiller.security.authz.Requires
import bg.taxfiller.security.authz.ResourceTypes
import com.fasterxml.jackson.databind.JsonNode
import jakarta.validation.Valid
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

/** Mailboxes (`/v1/mailboxes`): list, create (with the inbound address shown once), read, edit, delete, moves, history. */
@RestController
@RequestMapping("/mailboxes")
class MailboxController(
    private val records: RecordEndpoints,
    private val mailboxes: MailboxService,
) {
    @GetMapping
    @Requires("mail.read", resource = ResourceTypes.ACTIVE_FIRM)
    fun list(
        principal: Principal,
        params: MailboxListParams,
    ): RecordPage<MailboxData> {
        val query =
            records.mapper.query(
                params.status,
                RecordFilters(kind = params.kind),
                PageParams(limit = params.limit, cursor = params.cursor),
            )
        return records.list(MailboxKind, principal, query, MailboxData::class.java)
    }

    @PostMapping
    @Requires("firm.manage", resource = ResourceTypes.ACTIVE_FIRM)
    fun create(
        principal: Principal,
        @RequestHeader("Idempotency-Key", required = false) idempotencyKey: String?,
        @Valid @RequestBody body: MailboxData,
    ): ResponseEntity<RecordEnvelope<MailboxData>> = records.create(MailboxKind, principal, idempotencyKey, body, mailboxes::create)

    @GetMapping("/{id}")
    @Requires("mail.read", resource = "mailbox")
    fun get(
        principal: Principal,
        @PathVariable id: UUID,
    ): ResponseEntity<RecordEnvelope<MailboxData>> = records.get(Target(MailboxKind, principal, id), MailboxData::class.java)

    @PatchMapping("/{id}", consumes = [MergePatch.MEDIA_TYPE, "application/json"])
    @Requires("firm.manage", resource = "mailbox")
    fun edit(
        principal: Principal,
        @PathVariable id: UUID,
        @RequestHeader("If-Match", required = false) ifMatch: String?,
        @RequestBody patch: JsonNode,
    ): ResponseEntity<RecordEnvelope<MailboxData>> =
        records.edit(Target(MailboxKind, principal, id), ifMatch, patch, MailboxData::class.java)

    @DeleteMapping("/{id}")
    @Requires("firm.manage", resource = "mailbox")
    fun delete(
        principal: Principal,
        @PathVariable id: UUID,
        @RequestHeader("If-Match", required = false) ifMatch: String?,
    ): ResponseEntity<Void> = records.delete(Target(MailboxKind, principal, id), ifMatch)

    @PostMapping("/{id}/transitions")
    @Requires("firm.manage", resource = "mailbox")
    fun move(
        principal: Principal,
        @PathVariable id: UUID,
        @RequestHeader("If-Match", required = false) ifMatch: String?,
        @Valid @RequestBody body: TransitionRequest,
    ): ResponseEntity<RecordEnvelope<MailboxData>> =
        records.move(Target(MailboxKind, principal, id), ifMatch, body, MailboxData::class.java)

    @GetMapping("/{id}/history")
    @Requires("mail.read", resource = "mailbox")
    fun history(
        principal: Principal,
        @PathVariable id: UUID,
        @RequestParam(required = false) limit: Int?,
        @RequestParam(required = false) cursor: String?,
    ): HistoryPage = records.history(Target(MailboxKind, principal, id), limit, cursor)
}
