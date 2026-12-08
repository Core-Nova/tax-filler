package bg.taxfiller.work.controller

import bg.taxfiller.records.HistoryPage
import bg.taxfiller.records.MergePatch
import bg.taxfiller.records.RecordEnvelope
import bg.taxfiller.records.RecordPage
import bg.taxfiller.security.Principal
import bg.taxfiller.security.authz.Requires
import bg.taxfiller.security.authz.ResourceTypes
import bg.taxfiller.work.dto.AutomationData
import bg.taxfiller.work.dto.AutomationListParams
import bg.taxfiller.work.dto.TransitionRequest
import bg.taxfiller.work.mapper.PageParams
import bg.taxfiller.work.model.AutomationKind
import bg.taxfiller.work.model.RecordFilters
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

/** Automation rules (`/v1/automations`): everything with `automation.manage`. */
@RestController
@RequestMapping("/automations")
class AutomationController(
    private val records: RecordEndpoints,
) {
    @GetMapping
    @Requires("automation.manage", resource = ResourceTypes.ACTIVE_FIRM)
    fun list(
        principal: Principal,
        params: AutomationListParams,
    ): RecordPage<AutomationData> {
        val query = records.mapper.query(params.status, RecordFilters(), PageParams(params.q, params.sort, params.limit, params.cursor))
        return records.list(AutomationKind, principal, query, AutomationData::class.java)
    }

    @PostMapping
    @Requires("automation.manage", resource = ResourceTypes.ACTIVE_FIRM)
    fun create(
        principal: Principal,
        @RequestHeader("Idempotency-Key", required = false) idempotencyKey: String?,
        @Valid @RequestBody body: AutomationData,
    ): ResponseEntity<RecordEnvelope<AutomationData>> = records.create(AutomationKind, principal, idempotencyKey, body)

    @GetMapping("/{id}")
    @Requires("automation.manage", resource = "automation")
    fun get(
        principal: Principal,
        @PathVariable id: UUID,
    ): ResponseEntity<RecordEnvelope<AutomationData>> = records.get(Target(AutomationKind, principal, id), AutomationData::class.java)

    @PatchMapping("/{id}", consumes = [MergePatch.MEDIA_TYPE, "application/json"])
    @Requires("automation.manage", resource = "automation")
    fun edit(
        principal: Principal,
        @PathVariable id: UUID,
        @RequestHeader("If-Match", required = false) ifMatch: String?,
        @RequestBody patch: JsonNode,
    ): ResponseEntity<RecordEnvelope<AutomationData>> =
        records.edit(Target(AutomationKind, principal, id), ifMatch, patch, AutomationData::class.java)

    @DeleteMapping("/{id}")
    @Requires("automation.manage", resource = "automation")
    fun delete(
        principal: Principal,
        @PathVariable id: UUID,
        @RequestHeader("If-Match", required = false) ifMatch: String?,
    ): ResponseEntity<Void> = records.delete(Target(AutomationKind, principal, id), ifMatch)

    @PostMapping("/{id}/transitions")
    @Requires("automation.manage", resource = "automation")
    fun move(
        principal: Principal,
        @PathVariable id: UUID,
        @RequestHeader("If-Match", required = false) ifMatch: String?,
        @Valid @RequestBody body: TransitionRequest,
    ): ResponseEntity<RecordEnvelope<AutomationData>> =
        records.move(Target(AutomationKind, principal, id), ifMatch, body, AutomationData::class.java)

    @GetMapping("/{id}/history")
    @Requires("automation.manage", resource = "automation")
    fun history(
        principal: Principal,
        @PathVariable id: UUID,
        @RequestParam(required = false) limit: Int?,
        @RequestParam(required = false) cursor: String?,
    ): HistoryPage = records.history(Target(AutomationKind, principal, id), limit, cursor)
}
