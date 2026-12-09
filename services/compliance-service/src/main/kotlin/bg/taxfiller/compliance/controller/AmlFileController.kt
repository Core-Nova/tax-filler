package bg.taxfiller.compliance.controller

import bg.taxfiller.compliance.dto.AmlFileCreate
import bg.taxfiller.compliance.dto.AmlFileData
import bg.taxfiller.compliance.dto.AmlFileListParams
import bg.taxfiller.compliance.dto.TransitionRequest
import bg.taxfiller.compliance.mapper.PageParams
import bg.taxfiller.compliance.model.AmlFileKind
import bg.taxfiller.compliance.model.RecordFilters
import bg.taxfiller.compliance.model.ValidationFailedException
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
import java.time.LocalDate
import java.time.format.DateTimeParseException
import java.util.UUID

/** AML files (`/v1/aml-files`): list, start a file, read, edit the header, delete a draft, moves, history. */
@RestController
@RequestMapping("/aml-files")
class AmlFileController(
    private val records: RecordEndpoints,
) {
    @GetMapping
    @Requires("aml.read", resource = ResourceTypes.ACTIVE_FIRM)
    fun list(
        principal: Principal,
        params: AmlFileListParams,
    ): RecordPage<AmlFileData> {
        val filters = RecordFilters(client = params.client, rating = params.rating, dueBefore = dateOf(params.dueBefore))
        val query = records.mapper.query(params.status, filters, PageParams(params.q, params.sort, params.limit, params.cursor))
        return records.list(AmlFileKind, principal, query, AmlFileData::class.java)
    }

    @PostMapping
    @Requires("aml.write", resource = ResourceTypes.ACTIVE_FIRM)
    fun create(
        principal: Principal,
        @RequestHeader("Idempotency-Key", required = false) idempotencyKey: String?,
        @Valid @RequestBody body: AmlFileCreate,
    ): ResponseEntity<RecordEnvelope<AmlFileData>> = records.create(AmlFileKind, principal, idempotencyKey, body, AmlFileData::class.java)

    @GetMapping("/{id}")
    @Requires("aml.read", resource = "aml_file")
    fun get(
        principal: Principal,
        @PathVariable id: UUID,
    ): ResponseEntity<RecordEnvelope<AmlFileData>> = records.get(Target(AmlFileKind, principal, id), AmlFileData::class.java)

    @PatchMapping("/{id}", consumes = [MergePatch.MEDIA_TYPE, "application/json"])
    @Requires("aml.write", resource = "aml_file")
    fun edit(
        principal: Principal,
        @PathVariable id: UUID,
        @RequestHeader("If-Match", required = false) ifMatch: String?,
        @RequestBody patch: JsonNode,
    ): ResponseEntity<RecordEnvelope<AmlFileData>> =
        records.edit(Target(AmlFileKind, principal, id), ifMatch, patch, AmlFileData::class.java)

    @DeleteMapping("/{id}")
    @Requires("aml.write", resource = "aml_file")
    fun delete(
        principal: Principal,
        @PathVariable id: UUID,
        @RequestHeader("If-Match", required = false) ifMatch: String?,
    ): ResponseEntity<Void> = records.delete(Target(AmlFileKind, principal, id), ifMatch)

    @PostMapping("/{id}/transitions")
    @Requires("aml.write", resource = "aml_file")
    fun move(
        principal: Principal,
        @PathVariable id: UUID,
        @RequestHeader("If-Match", required = false) ifMatch: String?,
        @Valid @RequestBody body: TransitionRequest,
    ): ResponseEntity<RecordEnvelope<AmlFileData>> =
        records.move(Target(AmlFileKind, principal, id), ifMatch, body, AmlFileData::class.java)

    @GetMapping("/{id}/history")
    @Requires("aml.read", resource = "aml_file")
    fun history(
        principal: Principal,
        @PathVariable id: UUID,
        @RequestParam(required = false) limit: Int?,
        @RequestParam(required = false) cursor: String?,
    ): HistoryPage = records.history(Target(AmlFileKind, principal, id), limit, cursor)

    /** `dueBefore` as an ISO date: 400 `validation_failed` when it is not one. */
    private fun dateOf(text: String?): LocalDate? =
        text?.let {
            try {
                LocalDate.parse(it)
            } catch (_: DateTimeParseException) {
                throw ValidationFailedException("dueBefore", "invalid")
            }
        }
}
