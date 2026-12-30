// GENERATED from contracts/openapi/compliance.yaml by scripts/contract-servers.mjs.
// Do not edit: change the contract and run `pnpm contracts:servers`.
package bg.taxfiller.contracts.compliance

import org.springframework.format.annotation.DateTimeFormat
import org.springframework.http.HttpStatus
import org.springframework.http.ResponseEntity
import org.springframework.web.bind.annotation.DeleteMapping
import org.springframework.web.bind.annotation.GetMapping
import org.springframework.web.bind.annotation.PatchMapping
import org.springframework.web.bind.annotation.PathVariable
import org.springframework.web.bind.annotation.PostMapping
import org.springframework.web.bind.annotation.PutMapping
import org.springframework.web.bind.annotation.RequestBody
import org.springframework.web.bind.annotation.RequestHeader
import org.springframework.web.bind.annotation.RequestParam
import org.springframework.web.bind.annotation.ResponseStatus
import java.time.LocalDate
import java.util.UUID

// Not generated (implement these by hand):
//   GET /actuator/health/liveness (healthLive): outside /v1 (framework or @Unversioned)
//   GET /version (version): outside /v1 (framework or @Unversioned)

/** `POST /v1/aml-files/{id}/documents` of compliance-service (`addAmlDocument`). */
interface AddAmlDocumentEndpoint {
    @PostMapping("/aml-files/{id}/documents")
    fun addAmlDocument(
        @PathVariable("id") id: UUID,
        @RequestBody request: AmlDocumentRef,
        @RequestHeader("Idempotency-Key") idempotencyKey: UUID,
        @RequestHeader("If-Match") ifMatch: String,
    ): ResponseEntity<AmlFile>
}

/** `POST /v1/aml-files/{id}/owners` of compliance-service (`addBeneficialOwner`). */
interface AddBeneficialOwnerEndpoint {
    @PostMapping("/aml-files/{id}/owners")
    fun addBeneficialOwner(
        @PathVariable("id") id: UUID,
        @RequestBody request: BeneficialOwnerData,
        @RequestHeader("Idempotency-Key") idempotencyKey: UUID,
        @RequestHeader("If-Match") ifMatch: String,
    ): ResponseEntity<AmlFile>
}

/** `POST /v1/training-log` of compliance-service (`addTrainingEntry`). */
interface AddTrainingEntryEndpoint {
    @PostMapping("/training-log")
    @ResponseStatus(HttpStatus.CREATED)
    fun addTrainingEntry(
        @RequestBody request: TrainingEntryData,
        @RequestHeader("Idempotency-Key") idempotencyKey: UUID,
    ): TrainingEntry
}

/** `POST /v1/aml-files` of compliance-service (`createAmlFile`). */
interface CreateAmlFileEndpoint {
    @PostMapping("/aml-files")
    fun createAmlFile(
        @RequestBody request: AmlFileCreate,
        @RequestHeader("Idempotency-Key") idempotencyKey: UUID,
    ): ResponseEntity<AmlFile>
}

/** `DELETE /v1/aml-files/{id}` of compliance-service (`deleteAmlFile`). */
interface DeleteAmlFileEndpoint {
    @DeleteMapping("/aml-files/{id}")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    fun deleteAmlFile(
        @PathVariable("id") id: UUID,
        @RequestHeader("If-Match") ifMatch: String,
    )
}

/** `DELETE /v1/training-log/{id}` of compliance-service (`deleteTrainingEntry`). */
interface DeleteTrainingEntryEndpoint {
    @DeleteMapping("/training-log/{id}")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    fun deleteTrainingEntry(
        @PathVariable("id") id: UUID,
    )
}

/** `GET /v1/aml-files/{id}` of compliance-service (`getAmlFile`). */
interface GetAmlFileEndpoint {
    @GetMapping("/aml-files/{id}")
    fun getAmlFile(
        @PathVariable("id") id: UUID,
    ): ResponseEntity<AmlFile>
}

/** `PUT /v1/aml-files/{id}/hold` of compliance-service (`holdAmlFile`). */
interface HoldAmlFileEndpoint {
    @PutMapping("/aml-files/{id}/hold")
    fun holdAmlFile(
        @PathVariable("id") id: UUID,
        @RequestBody request: AmlHoldInput,
        @RequestHeader("If-Match") ifMatch: String,
    ): ResponseEntity<AmlFile>
}

/** `PUT /v1/aml-files/{id}/retention` of compliance-service (`lengthenAmlRetention`). */
interface LengthenAmlRetentionEndpoint {
    @PutMapping("/aml-files/{id}/retention")
    fun lengthenAmlRetention(
        @PathVariable("id") id: UUID,
        @RequestBody request: AmlRetentionInput,
        @RequestHeader("If-Match") ifMatch: String,
    ): ResponseEntity<AmlFile>
}

/** `DELETE /v1/aml-files/{id}/hold` of compliance-service (`liftAmlHold`). */
interface LiftAmlHoldEndpoint {
    @DeleteMapping("/aml-files/{id}/hold")
    fun liftAmlHold(
        @PathVariable("id") id: UUID,
        @RequestHeader("If-Match") ifMatch: String,
    ): ResponseEntity<AmlFile>
}

/** `GET /v1/aml-files/{id}/history` of compliance-service (`listAmlFileHistory`). */
interface ListAmlFileHistoryEndpoint {
    @GetMapping("/aml-files/{id}/history")
    fun listAmlFileHistory(
        @PathVariable("id") id: UUID,
        @RequestParam("limit", required = false) limit: Int?,
        @RequestParam("cursor", required = false) cursor: String?,
    ): HistoryPage
}

/** `GET /v1/aml-files` of compliance-service (`listAmlFiles`). */
interface ListAmlFilesEndpoint {
    @Suppress("LongParameterList") // the contract has this many parameters
    @GetMapping("/aml-files")
    fun listAmlFiles(
        @RequestParam("status", required = false) status: String?,
        @RequestParam("client", required = false) client: UUID?,
        @RequestParam("rating", required = false) rating: String?,
        @RequestParam("dueBefore", required = false) @DateTimeFormat(iso = DateTimeFormat.ISO.DATE) dueBefore: LocalDate?,
        @RequestParam("q", required = false) q: String?,
        @RequestParam("sort", required = false) sort: String?,
        @RequestParam("limit", required = false) limit: Int?,
        @RequestParam("cursor", required = false) cursor: String?,
    ): AmlFilePage
}

/** `GET /v1/aml-files/{id}/rounds` of compliance-service (`listAmlRounds`). */
interface ListAmlRoundsEndpoint {
    @GetMapping("/aml-files/{id}/rounds")
    fun listAmlRounds(
        @PathVariable("id") id: UUID,
    ): AmlRoundList
}

/** `GET /v1/record-kinds` of compliance-service (`listRecordKinds`). */
interface ListRecordKindsEndpoint {
    @GetMapping("/record-kinds")
    fun listRecordKinds(): RecordKindsPage
}

/** `GET /v1/training-log` of compliance-service (`listTrainingLog`). */
interface ListTrainingLogEndpoint {
    @GetMapping("/training-log")
    fun listTrainingLog(
        @RequestParam("member", required = false) member: UUID?,
        @RequestParam("year", required = false) year: Int?,
        @RequestParam("limit", required = false) limit: Int?,
        @RequestParam("cursor", required = false) cursor: String?,
    ): TrainingPage
}

/** `DELETE /v1/aml-files/{id}/documents/{documentId}` of compliance-service (`removeAmlDocument`). */
interface RemoveAmlDocumentEndpoint {
    @DeleteMapping("/aml-files/{id}/documents/{documentId}")
    fun removeAmlDocument(
        @PathVariable("id") id: UUID,
        @PathVariable("documentId") documentId: UUID,
        @RequestHeader("If-Match") ifMatch: String,
    ): ResponseEntity<AmlFile>
}

/** `DELETE /v1/aml-files/{id}/owners/{ownerId}` of compliance-service (`removeBeneficialOwner`). */
interface RemoveBeneficialOwnerEndpoint {
    @DeleteMapping("/aml-files/{id}/owners/{ownerId}")
    fun removeBeneficialOwner(
        @PathVariable("id") id: UUID,
        @PathVariable("ownerId") ownerId: UUID,
        @RequestHeader("If-Match") ifMatch: String,
    ): ResponseEntity<AmlFile>
}

/** `PUT /v1/aml-files/{id}/answers` of compliance-service (`setAmlAnswers`). */
interface SetAmlAnswersEndpoint {
    @PutMapping("/aml-files/{id}/answers")
    fun setAmlAnswers(
        @PathVariable("id") id: UUID,
        @RequestBody request: AmlAnswers,
        @RequestHeader("If-Match") ifMatch: String,
    ): ResponseEntity<AmlFile>
}

/** `PUT /v1/aml-files/{id}/checks/{key}` of compliance-service (`setAmlCheck`). */
interface SetAmlCheckEndpoint {
    @PutMapping("/aml-files/{id}/checks/{key}")
    fun setAmlCheck(
        @PathVariable("id") id: UUID,
        @PathVariable("key") key: String,
        @RequestBody request: AmlCheckInput,
        @RequestHeader("If-Match") ifMatch: String,
    ): ResponseEntity<AmlFile>
}

/** `POST /v1/aml-files/{id}/transitions` of compliance-service (`transitionAmlFile`). */
interface TransitionAmlFileEndpoint {
    @PostMapping("/aml-files/{id}/transitions")
    fun transitionAmlFile(
        @PathVariable("id") id: UUID,
        @RequestBody request: TransitionRequest,
        @RequestHeader("If-Match") ifMatch: String,
    ): ResponseEntity<AmlFile>
}

/** `PATCH /v1/aml-files/{id}` of compliance-service (`updateAmlFile`). */
interface UpdateAmlFileEndpoint {
    @PatchMapping("/aml-files/{id}")
    fun updateAmlFile(
        @PathVariable("id") id: UUID,
        @RequestBody request: AmlFileData,
        @RequestHeader("If-Match") ifMatch: String,
    ): ResponseEntity<AmlFile>
}

/** `PATCH /v1/aml-files/{id}/owners/{ownerId}` of compliance-service (`updateBeneficialOwner`). */
interface UpdateBeneficialOwnerEndpoint {
    @PatchMapping("/aml-files/{id}/owners/{ownerId}")
    fun updateBeneficialOwner(
        @PathVariable("id") id: UUID,
        @PathVariable("ownerId") ownerId: UUID,
        @RequestBody request: BeneficialOwnerData,
        @RequestHeader("If-Match") ifMatch: String,
    ): ResponseEntity<AmlFile>
}
