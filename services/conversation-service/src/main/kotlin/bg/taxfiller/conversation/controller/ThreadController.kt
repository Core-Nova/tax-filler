package bg.taxfiller.conversation.controller

import bg.taxfiller.conversation.dto.ThreadData
import bg.taxfiller.conversation.dto.ThreadListParams
import bg.taxfiller.conversation.dto.TransitionRequest
import bg.taxfiller.conversation.mapper.PageParams
import bg.taxfiller.conversation.model.RecordFilters
import bg.taxfiller.conversation.model.ThreadKind
import bg.taxfiller.conversation.model.ValidationFailedException
import bg.taxfiller.conversation.service.ThreadService
import bg.taxfiller.conversation.service.ThreadStateFilters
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
 * Threads (`/v1/threads`): list, read, edit the entity tags and the subject, archive and reopen, history. Threads are
 * made by inbound mail and by a client's first chat message; there is no create or delete.
 */
@RestController
@RequestMapping("/threads")
class ThreadController(
    private val records: RecordEndpoints,
    private val threads: ThreadService,
) {
    @GetMapping
    @Requires("mail.read", resource = ResourceTypes.ACTIVE_FIRM)
    fun list(
        principal: Principal,
        params: ThreadListParams,
    ): RecordPage<ThreadData> {
        val filters = RecordFilters(client = params.client, entity = params.entity, channel = params.channel)
        val query = records.mapper.query(params.status, filters, PageParams(params.q, params.sort, params.limit, params.cursor))
        val states = ThreadStateFilters(waiting(params.waiting), params.unread == true, params.overdue == true)
        return records.mapper.page(threads.list(records.mapper.caller(principal), query, states), ThreadData::class.java)
    }

    /** `waiting` is `us` or `client`; anything else is 400 `validation_failed` naming it. */
    private fun waiting(value: String?): String? {
        if (value != null && value != "us" && value != "client") throw ValidationFailedException("waiting", "invalid")
        return value
    }

    /** The caller's own read marker (AF13, flag `firm.thread_states`; 404 while off): every message up to now is read for them. */
    @PostMapping("/{id}/read")
    @Requires("mail.read", resource = "thread")
    fun read(
        principal: Principal,
        @PathVariable id: UUID,
    ): ResponseEntity<RecordEnvelope<ThreadData>> {
        threads.markRead(records.mapper.caller(principal), id, true)
        return records.get(Target(ThreadKind, principal, id), ThreadData::class.java)
    }

    /** Takes the caller's read marker away: the thread's incoming messages are unread for them again. */
    @PostMapping("/{id}/unread")
    @Requires("mail.read", resource = "thread")
    fun unread(
        principal: Principal,
        @PathVariable id: UUID,
    ): ResponseEntity<RecordEnvelope<ThreadData>> {
        threads.markRead(records.mapper.caller(principal), id, false)
        return records.get(Target(ThreadKind, principal, id), ThreadData::class.java)
    }

    @GetMapping("/{id}")
    @Requires("mail.read", resource = "thread")
    fun get(
        principal: Principal,
        @PathVariable id: UUID,
    ): ResponseEntity<RecordEnvelope<ThreadData>> = records.get(Target(ThreadKind, principal, id), ThreadData::class.java)

    @PatchMapping("/{id}", consumes = [MergePatch.MEDIA_TYPE, "application/json"])
    @Requires("triage.manage", resource = "thread")
    fun edit(
        principal: Principal,
        @PathVariable id: UUID,
        @RequestHeader("If-Match", required = false) ifMatch: String?,
        @RequestBody patch: JsonNode,
    ): ResponseEntity<RecordEnvelope<ThreadData>> = records.edit(Target(ThreadKind, principal, id), ifMatch, patch, ThreadData::class.java)

    @PostMapping("/{id}/transitions")
    @Requires("triage.manage", resource = "thread")
    fun move(
        principal: Principal,
        @PathVariable id: UUID,
        @RequestHeader("If-Match", required = false) ifMatch: String?,
        @Valid @RequestBody body: TransitionRequest,
    ): ResponseEntity<RecordEnvelope<ThreadData>> = records.move(Target(ThreadKind, principal, id), ifMatch, body, ThreadData::class.java)

    @GetMapping("/{id}/history")
    @Requires("mail.read", resource = "thread")
    fun history(
        principal: Principal,
        @PathVariable id: UUID,
        @RequestParam(required = false) limit: Int?,
        @RequestParam(required = false) cursor: String?,
    ): HistoryPage = records.history(Target(ThreadKind, principal, id), limit, cursor)
}
