package bg.taxfiller.compliance.controller

import bg.taxfiller.compliance.dto.AmlAnswers
import bg.taxfiller.compliance.dto.AmlCheckInput
import bg.taxfiller.compliance.dto.AmlDocumentRef
import bg.taxfiller.compliance.dto.AmlFileData
import bg.taxfiller.compliance.dto.BeneficialOwnerData
import bg.taxfiller.compliance.model.AmlFileKind
import bg.taxfiller.compliance.model.ValidationFailedException
import bg.taxfiller.compliance.service.AddedPart
import bg.taxfiller.compliance.service.AmlPartsService
import bg.taxfiller.compliance.service.CheckResult
import bg.taxfiller.records.MergePatch
import bg.taxfiller.records.RecordEnvelope
import bg.taxfiller.security.Principal
import bg.taxfiller.security.authz.Requires
import com.fasterxml.jackson.databind.JsonNode
import com.fasterxml.jackson.databind.node.ObjectNode
import jakarta.validation.Valid
import org.springframework.http.ResponseEntity
import org.springframework.web.bind.annotation.DeleteMapping
import org.springframework.web.bind.annotation.PatchMapping
import org.springframework.web.bind.annotation.PathVariable
import org.springframework.web.bind.annotation.PostMapping
import org.springframework.web.bind.annotation.PutMapping
import org.springframework.web.bind.annotation.RequestBody
import org.springframework.web.bind.annotation.RequestHeader
import org.springframework.web.bind.annotation.RequestMapping
import org.springframework.web.bind.annotation.RestController
import java.util.UUID

/**
 * The parts of an AML file (`/v1/aml-files/{id}/...`): the risk answers, one check, beneficial owners and document
 * references. Each answers the whole file with its new version.
 */
@RestController
@RequestMapping("/aml-files/{id}")
class AmlPartsController(
    private val records: RecordEndpoints,
    private val parts: AmlPartsService,
) {
    @PutMapping("/answers")
    @Requires("aml.write", resource = "aml_file")
    fun answers(
        principal: Principal,
        @PathVariable id: UUID,
        @RequestHeader("If-Match", required = false) ifMatch: String?,
        @Valid @RequestBody body: AmlAnswers,
    ): ResponseEntity<RecordEnvelope<AmlFileData>> =
        records.ok(parts.setAnswers(target(principal, id, ifMatch), records.mapper.data(body)), AmlFileData::class.java)

    @PutMapping("/checks/{key}")
    @Requires("aml.write", resource = "aml_file")
    fun check(
        principal: Principal,
        @PathVariable id: UUID,
        @PathVariable key: String,
        @RequestHeader("If-Match", required = false) ifMatch: String?,
        @Valid @RequestBody body: AmlCheckInput,
    ): ResponseEntity<RecordEnvelope<AmlFileData>> {
        val result = CheckResult(body.done!!, body.evidenceDate, body.note)
        return records.ok(parts.setCheck(target(principal, id, ifMatch), key, result), AmlFileData::class.java)
    }

    @PostMapping("/owners")
    @Requires("aml.write", resource = "aml_file")
    fun addOwner(
        principal: Principal,
        @PathVariable id: UUID,
        @RequestHeader("Idempotency-Key", required = false) idempotencyKey: String?,
        @RequestHeader("If-Match", required = false) ifMatch: String?,
        @Valid @RequestBody body: BeneficialOwnerData,
    ): ResponseEntity<RecordEnvelope<AmlFileData>> =
        records.created(parts.addOwner(target(principal, id, ifMatch), added(idempotencyKey, body)), AmlFileData::class.java)

    @PatchMapping("/owners/{ownerId}", consumes = [MergePatch.MEDIA_TYPE, "application/json"])
    @Requires("aml.write", resource = "aml_file")
    fun editOwner(
        principal: Principal,
        @PathVariable id: UUID,
        @PathVariable ownerId: UUID,
        @RequestHeader("If-Match", required = false) ifMatch: String?,
        @RequestBody patch: JsonNode,
    ): ResponseEntity<RecordEnvelope<AmlFileData>> {
        val body = patch as? ObjectNode ?: throw ValidationFailedException("data", "not_an_object")
        return records.ok(parts.editOwner(target(principal, id, ifMatch), ownerId, body), AmlFileData::class.java)
    }

    @DeleteMapping("/owners/{ownerId}")
    @Requires("aml.write", resource = "aml_file")
    fun removeOwner(
        principal: Principal,
        @PathVariable id: UUID,
        @PathVariable ownerId: UUID,
        @RequestHeader("If-Match", required = false) ifMatch: String?,
    ): ResponseEntity<RecordEnvelope<AmlFileData>> =
        records.ok(parts.removeOwner(target(principal, id, ifMatch), ownerId), AmlFileData::class.java)

    @PostMapping("/documents")
    @Requires("aml.write", resource = "aml_file")
    fun addDocument(
        principal: Principal,
        @PathVariable id: UUID,
        @RequestHeader("Idempotency-Key", required = false) idempotencyKey: String?,
        @RequestHeader("If-Match", required = false) ifMatch: String?,
        @Valid @RequestBody body: AmlDocumentRef,
    ): ResponseEntity<RecordEnvelope<AmlFileData>> {
        val reference = body.copy(addedAt = null, supersededAt = null, supersededBy = null)
        return records.created(parts.addDocument(target(principal, id, ifMatch), added(idempotencyKey, reference)), AmlFileData::class.java)
    }

    @DeleteMapping("/documents/{documentId}")
    @Requires("aml.write", resource = "aml_file")
    fun removeDocument(
        principal: Principal,
        @PathVariable id: UUID,
        @PathVariable documentId: UUID,
        @RequestHeader("If-Match", required = false) ifMatch: String?,
    ): ResponseEntity<RecordEnvelope<AmlFileData>> =
        records.ok(parts.removeDocument(target(principal, id, ifMatch), documentId), AmlFileData::class.java)

    private fun target(
        principal: Principal,
        id: UUID,
        ifMatch: String?,
    ) = records.change(Target(AmlFileKind, principal, id), ifMatch)

    private fun added(
        idempotencyKey: String?,
        body: Any,
    ) = AddedPart(records.key(idempotencyKey), records.mapper.requestText(body), records.mapper.data(body))
}
