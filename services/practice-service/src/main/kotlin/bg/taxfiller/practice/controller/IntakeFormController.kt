package bg.taxfiller.practice.controller

import bg.taxfiller.practice.dto.IntakeFormData
import bg.taxfiller.practice.dto.StatusClientListParams
import bg.taxfiller.practice.dto.TransitionRequest
import bg.taxfiller.practice.mapper.PageParams
import bg.taxfiller.practice.model.IntakeFormKind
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

/** Intake forms and their answers (`/v1/intake-forms`). */
@RestController
@RequestMapping("/intake-forms")
class IntakeFormController(
    private val records: RecordEndpoints,
) {
    @GetMapping
    @Requires("client.read", resource = ResourceTypes.ACTIVE_FIRM)
    fun list(
        principal: Principal,
        params: StatusClientListParams,
    ): RecordPage<IntakeFormData> {
        val page = PageParams(params.q, params.sort, params.limit, params.cursor)
        val query = records.mapper.query(status = params.status, client = params.client, page = page)
        return records.list(IntakeFormKind, principal, query, IntakeFormData::class.java)
    }

    @PostMapping
    @Requires("client.write", resource = ResourceTypes.ACTIVE_FIRM)
    fun create(
        principal: Principal,
        @RequestHeader("Idempotency-Key", required = false) idempotencyKey: String?,
        @Valid @RequestBody body: IntakeFormData,
    ): ResponseEntity<RecordEnvelope<IntakeFormData>> = records.create(IntakeFormKind, principal, idempotencyKey, body)

    @GetMapping("/{id}")
    @Requires("client.read", resource = "intake_form")
    fun get(
        principal: Principal,
        @PathVariable id: UUID,
    ): ResponseEntity<RecordEnvelope<IntakeFormData>> = records.get(Target(IntakeFormKind, principal, id), IntakeFormData::class.java)

    @PatchMapping("/{id}", consumes = [MergePatch.MEDIA_TYPE, "application/json"])
    @Requires("client.write", resource = "intake_form")
    fun edit(
        principal: Principal,
        @PathVariable id: UUID,
        @RequestHeader("If-Match", required = false) ifMatch: String?,
        @RequestBody patch: JsonNode,
    ): ResponseEntity<RecordEnvelope<IntakeFormData>> =
        records.edit(Target(IntakeFormKind, principal, id), ifMatch, patch, IntakeFormData::class.java)

    @DeleteMapping("/{id}")
    @Requires("client.write", resource = "intake_form")
    fun delete(
        principal: Principal,
        @PathVariable id: UUID,
        @RequestHeader("If-Match", required = false) ifMatch: String?,
    ): ResponseEntity<Void> = records.delete(Target(IntakeFormKind, principal, id), ifMatch)

    @PostMapping("/{id}/transitions")
    @Requires("client.write", resource = "intake_form")
    fun move(
        principal: Principal,
        @PathVariable id: UUID,
        @RequestHeader("If-Match", required = false) ifMatch: String?,
        @Valid @RequestBody body: TransitionRequest,
    ): ResponseEntity<RecordEnvelope<IntakeFormData>> =
        records.move(Target(IntakeFormKind, principal, id), ifMatch, body, IntakeFormData::class.java)

    @GetMapping("/{id}/history")
    @Requires("client.read", resource = "intake_form")
    fun history(
        principal: Principal,
        @PathVariable id: UUID,
        @RequestParam(required = false) limit: Int?,
        @RequestParam(required = false) cursor: String?,
    ): HistoryPage = records.history(Target(IntakeFormKind, principal, id), limit, cursor)
}
