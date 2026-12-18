package bg.taxfiller.conversation.controller

import bg.taxfiller.conversation.dto.AssignInput
import bg.taxfiller.conversation.dto.BulkRequest
import bg.taxfiller.conversation.dto.BulkResult
import bg.taxfiller.conversation.dto.DoneInput
import bg.taxfiller.conversation.dto.FileInput
import bg.taxfiller.conversation.dto.PriorityInput
import bg.taxfiller.conversation.dto.SnoozeInput
import bg.taxfiller.conversation.dto.ToTaskInput
import bg.taxfiller.conversation.dto.TriageItemData
import bg.taxfiller.conversation.dto.TriageListParams
import bg.taxfiller.conversation.mapper.PageParams
import bg.taxfiller.conversation.model.RecordFilters
import bg.taxfiller.conversation.model.TriageItemKind
import bg.taxfiller.conversation.service.TriageCommand
import bg.taxfiller.conversation.service.TriageService
import bg.taxfiller.records.HistoryPage
import bg.taxfiller.records.RecordEnvelope
import bg.taxfiller.records.RecordPage
import bg.taxfiller.security.Principal
import bg.taxfiller.security.authz.Requires
import bg.taxfiller.security.authz.ResourceTypes
import jakarta.validation.Valid
import org.springframework.http.ResponseEntity
import org.springframework.web.bind.annotation.GetMapping
import org.springframework.web.bind.annotation.PathVariable
import org.springframework.web.bind.annotation.PostMapping
import org.springframework.web.bind.annotation.RequestBody
import org.springframework.web.bind.annotation.RequestHeader
import org.springframework.web.bind.annotation.RequestMapping
import org.springframework.web.bind.annotation.RequestParam
import org.springframework.web.bind.annotation.RestController
import java.util.UUID

/**
 * Triage items (`/v1/triage-items`): list, read, history, the commands `assign`, `snooze`, `file`, `done`,
 * `priority` and `to-task`, and bulk. Items are made by the inbound webhook; there is no create.
 */
@RestController
@RequestMapping("/triage-items")
class TriageController(
    private val records: RecordEndpoints,
    private val triage: TriageService,
) {
    @GetMapping
    @Requires("mail.read", resource = ResourceTypes.ACTIVE_FIRM)
    fun list(
        principal: Principal,
        params: TriageListParams,
    ): RecordPage<TriageItemData> {
        val filters =
            RecordFilters(
                client = params.client,
                entity = params.entity,
                assignee = params.assignee?.toString(),
                mailbox = params.mailbox,
                coveredFor = params.coveredFor?.toString(),
            )
        val query = records.mapper.query(params.status, filters, PageParams(params.q, params.sort, params.limit, params.cursor))
        return records.mapper.page(triage.list(records.mapper.caller(principal), query, params.overdue == true), TriageItemData::class.java)
    }

    @GetMapping("/{id}")
    @Requires("mail.read", resource = "triage_item")
    fun get(
        principal: Principal,
        @PathVariable id: UUID,
    ): ResponseEntity<RecordEnvelope<TriageItemData>> = records.get(Target(TriageItemKind, principal, id), TriageItemData::class.java)

    @GetMapping("/{id}/history")
    @Requires("mail.read", resource = "triage_item")
    fun history(
        principal: Principal,
        @PathVariable id: UUID,
        @RequestParam(required = false) limit: Int?,
        @RequestParam(required = false) cursor: String?,
    ): HistoryPage = records.history(Target(TriageItemKind, principal, id), limit, cursor)

    @PostMapping("/{id}/assign")
    @Requires("triage.manage", resource = "triage_item")
    fun assign(
        principal: Principal,
        @PathVariable id: UUID,
        @RequestHeader("If-Match", required = false) ifMatch: String?,
        @Valid @RequestBody body: AssignInput,
    ): ResponseEntity<RecordEnvelope<TriageItemData>> =
        run(principal, id, ifMatch, TriageCommand(TriageItemKind.ASSIGN, mapOf("assigneeId" to body.assigneeId.toString())))

    /** Waiting on the client (AF37, flag `firm.inbox_tools`; 404 while it is off). */
    @PostMapping("/{id}/wait")
    @Requires("triage.manage", resource = "triage_item")
    fun wait(
        principal: Principal,
        @PathVariable id: UUID,
        @RequestHeader("If-Match", required = false) ifMatch: String?,
    ): ResponseEntity<RecordEnvelope<TriageItemData>> = run(principal, id, ifMatch, TriageCommand(TriageItemKind.WAIT, emptyMap()))

    @PostMapping("/{id}/snooze")
    @Requires("triage.manage", resource = "triage_item")
    fun snooze(
        principal: Principal,
        @PathVariable id: UUID,
        @RequestHeader("If-Match", required = false) ifMatch: String?,
        @Valid @RequestBody body: SnoozeInput,
    ): ResponseEntity<RecordEnvelope<TriageItemData>> =
        run(principal, id, ifMatch, TriageCommand(TriageItemKind.SNOOZE, mapOf("until" to body.until.toString())))

    @PostMapping("/{id}/file")
    @Requires("triage.manage", resource = "triage_item")
    fun file(
        principal: Principal,
        @PathVariable id: UUID,
        @RequestHeader("If-Match", required = false) ifMatch: String?,
        @Valid @RequestBody body: FileInput,
    ): ResponseEntity<RecordEnvelope<TriageItemData>> {
        val input =
            mapOf(
                "clientId" to body.clientId.toString(),
                "entityId" to body.entityId?.toString(),
                "saveAttachments" to body.saveAttachments,
            )
        return run(principal, id, ifMatch, TriageCommand(TriageItemKind.FILE, input))
    }

    @PostMapping("/{id}/done")
    @Requires("triage.manage", resource = "triage_item")
    fun done(
        principal: Principal,
        @PathVariable id: UUID,
        @RequestHeader("If-Match", required = false) ifMatch: String?,
        @Valid @RequestBody body: DoneInput,
    ): ResponseEntity<RecordEnvelope<TriageItemData>> =
        run(principal, id, ifMatch, TriageCommand(TriageItemKind.CLOSE, mapOf("resolution" to body.resolution)))

    @PostMapping("/{id}/priority")
    @Requires("triage.manage", resource = "triage_item")
    fun priority(
        principal: Principal,
        @PathVariable id: UUID,
        @RequestHeader("If-Match", required = false) ifMatch: String?,
        @Valid @RequestBody body: PriorityInput,
    ): ResponseEntity<RecordEnvelope<TriageItemData>> =
        run(principal, id, ifMatch, TriageCommand(TriageItemKind.PRIORITY, mapOf("priority" to body.priority)))

    @PostMapping("/{id}/to-task")
    @Requires("triage.manage", resource = "triage_item")
    fun toTask(
        principal: Principal,
        @PathVariable id: UUID,
        @RequestHeader("If-Match", required = false) ifMatch: String?,
        @Valid @RequestBody body: ToTaskInput,
    ): ResponseEntity<RecordEnvelope<TriageItemData>> {
        val input = mapOf("title" to body.title, "assigneeId" to body.assigneeId?.toString(), "due" to body.due?.toString())
        return run(principal, id, ifMatch, TriageCommand(TriageItemKind.TO_TASK, input))
    }

    @PostMapping("/bulk")
    @Requires("triage.manage", resource = ResourceTypes.ACTIVE_FIRM)
    fun bulk(
        principal: Principal,
        @Valid @RequestBody body: BulkRequest,
    ): BulkResult {
        val command = TriageCommand(body.action.orEmpty(), body.input.orEmpty())
        return records.mapper.bulk(triage.bulk(records.mapper.caller(principal), body.ids.orEmpty(), command))
    }

    private fun run(
        principal: Principal,
        id: UUID,
        ifMatch: String?,
        command: TriageCommand,
    ): ResponseEntity<RecordEnvelope<TriageItemData>> =
        records.ok(triage.run(records.mapper.caller(principal), id, ifMatch, command), TriageItemData::class.java)
}
