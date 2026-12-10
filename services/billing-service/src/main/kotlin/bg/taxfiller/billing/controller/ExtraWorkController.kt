package bg.taxfiller.billing.controller

import bg.taxfiller.billing.dto.ExtraWorkData
import bg.taxfiller.billing.dto.ExtraWorkListParams
import bg.taxfiller.billing.dto.TransitionRequest
import bg.taxfiller.billing.mapper.PageParams
import bg.taxfiller.billing.model.ExtraWorkKind
import bg.taxfiller.billing.model.RecordFilters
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

/** Extra work (`/v1/extra-work`): list, record, read, edit, delete, write off and take back, history. */
@RestController
@RequestMapping("/extra-work")
class ExtraWorkController(
    private val records: RecordEndpoints,
) {
    @GetMapping
    @Requires("invoice.read", resource = ResourceTypes.ACTIVE_FIRM)
    fun list(
        principal: Principal,
        params: ExtraWorkListParams,
    ): RecordPage<ExtraWorkData> {
        val query =
            records.mapper.query(
                params.status,
                RecordFilters(client = params.client),
                PageParams(params.q, params.sort, params.limit, params.cursor),
            )
        return records.list(ExtraWorkKind, principal, query, ExtraWorkData::class.java)
    }

    @PostMapping
    @Requires("invoice.issue", resource = ResourceTypes.ACTIVE_FIRM)
    fun create(
        principal: Principal,
        @RequestHeader("Idempotency-Key", required = false) idempotencyKey: String?,
        @Valid @RequestBody body: ExtraWorkData,
    ): ResponseEntity<RecordEnvelope<ExtraWorkData>> =
        records.create(ExtraWorkKind, principal, idempotencyKey, body, ExtraWorkData::class.java)

    @GetMapping("/{id}")
    @Requires("invoice.read", resource = "extra_work")
    fun get(
        principal: Principal,
        @PathVariable id: UUID,
    ): ResponseEntity<RecordEnvelope<ExtraWorkData>> = records.get(Target(ExtraWorkKind, principal, id), ExtraWorkData::class.java)

    @PatchMapping("/{id}", consumes = [MergePatch.MEDIA_TYPE, "application/json"])
    @Requires("invoice.issue", resource = "extra_work")
    fun edit(
        principal: Principal,
        @PathVariable id: UUID,
        @RequestHeader("If-Match", required = false) ifMatch: String?,
        @RequestBody patch: JsonNode,
    ): ResponseEntity<RecordEnvelope<ExtraWorkData>> =
        records.edit(Target(ExtraWorkKind, principal, id), ifMatch, patch, ExtraWorkData::class.java)

    @DeleteMapping("/{id}")
    @Requires("invoice.issue", resource = "extra_work")
    fun delete(
        principal: Principal,
        @PathVariable id: UUID,
        @RequestHeader("If-Match", required = false) ifMatch: String?,
    ): ResponseEntity<Void> = records.delete(Target(ExtraWorkKind, principal, id), ifMatch)

    @PostMapping("/{id}/transitions")
    @Requires("invoice.credit", resource = "extra_work")
    fun move(
        principal: Principal,
        @PathVariable id: UUID,
        @RequestHeader("If-Match", required = false) ifMatch: String?,
        @Valid @RequestBody body: TransitionRequest,
    ): ResponseEntity<RecordEnvelope<ExtraWorkData>> =
        records.move(Target(ExtraWorkKind, principal, id), ifMatch, body, ExtraWorkData::class.java)

    @GetMapping("/{id}/history")
    @Requires("invoice.read", resource = "extra_work")
    fun history(
        principal: Principal,
        @PathVariable id: UUID,
        @RequestParam(required = false) limit: Int?,
        @RequestParam(required = false) cursor: String?,
    ): HistoryPage = records.history(Target(ExtraWorkKind, principal, id), limit, cursor)
}
