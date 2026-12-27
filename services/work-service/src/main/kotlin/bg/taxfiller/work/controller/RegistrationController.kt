package bg.taxfiller.work.controller

import bg.taxfiller.records.HistoryPage
import bg.taxfiller.records.MergePatch
import bg.taxfiller.records.RecordEnvelope
import bg.taxfiller.records.RecordPage
import bg.taxfiller.security.Principal
import bg.taxfiller.security.authz.Requires
import bg.taxfiller.security.authz.ResourceTypes
import bg.taxfiller.work.dto.FollowUpsRequest
import bg.taxfiller.work.dto.RegistrationData
import bg.taxfiller.work.dto.RegistrationListParams
import bg.taxfiller.work.dto.RegistrationTypesResponse
import bg.taxfiller.work.dto.TransitionRequest
import bg.taxfiller.work.mapper.PageParams
import bg.taxfiller.work.mapper.RegistrationTypeMapper
import bg.taxfiller.work.model.RecordFilters
import bg.taxfiller.work.model.RegistrationKind
import bg.taxfiller.work.service.RegistrationFollowUps
import bg.taxfiller.work.service.RegistrationTypes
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

/** The kinds of registrations and certificates (`/v1/registration-types`): the country's data, the same for every firm. */
@RestController
class RegistrationTypeController(
    private val types: RegistrationTypes,
    private val mapper: RegistrationTypeMapper,
) {
    @GetMapping("/registration-types")
    @Requires("job.read", resource = ResourceTypes.ACTIVE_FIRM)
    fun list(): RegistrationTypesResponse = mapper.types(types.data)
}

/**
 * Registrations and certificates (`/v1/registrations`, TX14, behind `firm.registrations`): the record pattern with `job.read` and
 * `job.write`; `file` and `answer` need `job.file`, decided in the service; and the jobs of the work after the entry.
 */
@RestController
@RequestMapping("/registrations")
class RegistrationController(
    private val records: RecordEndpoints,
    private val followUps: RegistrationFollowUps,
) {
    @GetMapping
    @Requires("job.read", resource = ResourceTypes.ACTIVE_FIRM)
    fun list(
        principal: Principal,
        params: RegistrationListParams,
    ): RecordPage<RegistrationData> {
        val filters =
            RecordFilters(client = params.client, entity = params.entity, assignee = params.assignee?.toString(), kind = params.kind)
        val query = records.mapper.query(params.status, filters, PageParams(params.q, params.sort, params.limit, params.cursor))
        return records.list(RegistrationKind, principal, query, RegistrationData::class.java)
    }

    @PostMapping
    @Requires("job.write", resource = ResourceTypes.ACTIVE_FIRM)
    fun create(
        principal: Principal,
        @RequestHeader("Idempotency-Key", required = false) idempotencyKey: String?,
        @Valid @RequestBody body: RegistrationData,
    ): ResponseEntity<RecordEnvelope<RegistrationData>> = records.create(RegistrationKind, principal, idempotencyKey, body)

    @GetMapping("/{id}")
    @Requires("job.read", resource = "registration")
    fun get(
        principal: Principal,
        @PathVariable id: UUID,
    ): ResponseEntity<RecordEnvelope<RegistrationData>> = records.get(Target(RegistrationKind, principal, id), RegistrationData::class.java)

    @PatchMapping("/{id}", consumes = [MergePatch.MEDIA_TYPE, "application/json"])
    @Requires("job.write", resource = "registration")
    fun edit(
        principal: Principal,
        @PathVariable id: UUID,
        @RequestHeader("If-Match", required = false) ifMatch: String?,
        @RequestBody patch: JsonNode,
    ): ResponseEntity<RecordEnvelope<RegistrationData>> =
        records.edit(Target(RegistrationKind, principal, id), ifMatch, patch, RegistrationData::class.java)

    @DeleteMapping("/{id}")
    @Requires("job.write", resource = "registration")
    fun delete(
        principal: Principal,
        @PathVariable id: UUID,
        @RequestHeader("If-Match", required = false) ifMatch: String?,
    ): ResponseEntity<Void> = records.delete(Target(RegistrationKind, principal, id), ifMatch)

    @PostMapping("/{id}/transitions")
    @Requires("job.write", resource = "registration")
    fun move(
        principal: Principal,
        @PathVariable id: UUID,
        @RequestHeader("If-Match", required = false) ifMatch: String?,
        @Valid @RequestBody body: TransitionRequest,
    ): ResponseEntity<RecordEnvelope<RegistrationData>> =
        records.move(Target(RegistrationKind, principal, id), ifMatch, body, RegistrationData::class.java)

    @PostMapping("/{id}/follow-ups")
    @Requires("job.write", resource = "registration")
    fun followUps(
        principal: Principal,
        @PathVariable id: UUID,
        @Valid @RequestBody(required = false) body: FollowUpsRequest?,
    ): ResponseEntity<RecordEnvelope<RegistrationData>> =
        records.ok(followUps.make(records.mapper.caller(principal), id, body?.keys), RegistrationData::class.java)

    @GetMapping("/{id}/history")
    @Requires("job.read", resource = "registration")
    fun history(
        principal: Principal,
        @PathVariable id: UUID,
        @RequestParam(required = false) limit: Int?,
        @RequestParam(required = false) cursor: String?,
    ): HistoryPage = records.history(Target(RegistrationKind, principal, id), limit, cursor)
}
