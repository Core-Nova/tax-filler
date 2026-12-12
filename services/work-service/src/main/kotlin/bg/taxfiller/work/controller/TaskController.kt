package bg.taxfiller.work.controller

import bg.taxfiller.records.HistoryPage
import bg.taxfiller.records.MergePatch
import bg.taxfiller.records.RecordEnvelope
import bg.taxfiller.records.RecordPage
import bg.taxfiller.security.Principal
import bg.taxfiller.security.authz.Requires
import bg.taxfiller.security.authz.ResourceTypes
import bg.taxfiller.work.dto.BulkRequest
import bg.taxfiller.work.dto.BulkResult
import bg.taxfiller.work.dto.TaskData
import bg.taxfiller.work.dto.TaskListParams
import bg.taxfiller.work.dto.TransitionRequest
import bg.taxfiller.work.mapper.PageParams
import bg.taxfiller.work.model.RecordFilters
import bg.taxfiller.work.model.TaskKind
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

/** Tasks (`/v1/tasks`): list, create, read, edit, delete, moves, history and bulk. */
@RestController
@RequestMapping("/tasks")
class TaskController(
    private val records: RecordEndpoints,
) {
    @GetMapping
    @Requires("job.read", resource = ResourceTypes.ACTIVE_FIRM)
    fun list(
        principal: Principal,
        params: TaskListParams,
    ): RecordPage<TaskData> {
        val filters =
            RecordFilters(
                client = params.client,
                entity = params.entity,
                assignee = params.assignee?.toString(),
                job = params.job,
                due = params.due?.toString(),
                coveredFor = params.coveredFor?.toString(),
            )
        val query = records.mapper.query(params.status, filters, PageParams(params.q, params.sort, params.limit, params.cursor))
        return records.list(TaskKind, principal, query, TaskData::class.java)
    }

    @PostMapping
    @Requires("job.write", resource = ResourceTypes.ACTIVE_FIRM)
    fun create(
        principal: Principal,
        @RequestHeader("Idempotency-Key", required = false) idempotencyKey: String?,
        @Valid @RequestBody body: TaskData,
    ): ResponseEntity<RecordEnvelope<TaskData>> = records.create(TaskKind, principal, idempotencyKey, body)

    @GetMapping("/{id}")
    @Requires("job.read", resource = "task")
    fun get(
        principal: Principal,
        @PathVariable id: UUID,
    ): ResponseEntity<RecordEnvelope<TaskData>> = records.get(Target(TaskKind, principal, id), TaskData::class.java)

    @PatchMapping("/{id}", consumes = [MergePatch.MEDIA_TYPE, "application/json"])
    @Requires("job.write", resource = "task")
    fun edit(
        principal: Principal,
        @PathVariable id: UUID,
        @RequestHeader("If-Match", required = false) ifMatch: String?,
        @RequestBody patch: JsonNode,
    ): ResponseEntity<RecordEnvelope<TaskData>> = records.edit(Target(TaskKind, principal, id), ifMatch, patch, TaskData::class.java)

    @DeleteMapping("/{id}")
    @Requires("job.write", resource = "task")
    fun delete(
        principal: Principal,
        @PathVariable id: UUID,
        @RequestHeader("If-Match", required = false) ifMatch: String?,
    ): ResponseEntity<Void> = records.delete(Target(TaskKind, principal, id), ifMatch)

    @PostMapping("/{id}/transitions")
    @Requires("job.write", resource = "task")
    fun move(
        principal: Principal,
        @PathVariable id: UUID,
        @RequestHeader("If-Match", required = false) ifMatch: String?,
        @Valid @RequestBody body: TransitionRequest,
    ): ResponseEntity<RecordEnvelope<TaskData>> = records.move(Target(TaskKind, principal, id), ifMatch, body, TaskData::class.java)

    @GetMapping("/{id}/history")
    @Requires("job.read", resource = "task")
    fun history(
        principal: Principal,
        @PathVariable id: UUID,
        @RequestParam(required = false) limit: Int?,
        @RequestParam(required = false) cursor: String?,
    ): HistoryPage = records.history(Target(TaskKind, principal, id), limit, cursor)

    @PostMapping("/bulk")
    @Requires("job.write", resource = ResourceTypes.ACTIVE_FIRM)
    fun bulk(
        principal: Principal,
        @Valid @RequestBody body: BulkRequest,
    ): BulkResult = records.bulk(TaskKind, principal, body)
}
