// GENERATED from contracts/openapi/submission.yaml by scripts/contract-servers.mjs.
// Do not edit: change the contract and run `pnpm contracts:servers`.
package bg.taxfiller.contracts.submission

import org.springframework.http.ResponseEntity
import org.springframework.web.bind.annotation.GetMapping
import org.springframework.web.bind.annotation.PathVariable
import org.springframework.web.bind.annotation.PostMapping
import org.springframework.web.bind.annotation.RequestBody
import org.springframework.web.bind.annotation.RequestHeader
import org.springframework.web.bind.annotation.RequestParam
import java.util.UUID

// Not generated (implement these by hand):
//   GET /v1/preparations/{id}/form.pdf (downloadFormPdf): answer application/pdf
//   GET /actuator/health/liveness (healthLive): outside /v1 (framework or @Unversioned)
//   GET /version (version): outside /v1 (framework or @Unversioned)

/** `GET /v1/users/me/export` of submission-service (`exportMyPreparations`). */
interface ExportMyPreparationsEndpoint {
    @GetMapping("/users/me/export")
    fun exportMyPreparations(): SubmissionExport
}

/** `GET /v1/preparations/{id}` of submission-service (`getPreparation`). */
interface GetPreparationEndpoint {
    @GetMapping("/preparations/{id}")
    fun getPreparation(
        @PathVariable("id") id: UUID,
    ): Preparation
}

/** `GET /v1/preparations` of submission-service (`listPreparations`). */
interface ListPreparationsEndpoint {
    @GetMapping("/preparations")
    fun listPreparations(
        @RequestParam("caseId") caseId: UUID,
    ): ListPreparationsResponse
}

/** `POST /v1/preparations` of submission-service (`prepareReturn`). */
interface PrepareReturnEndpoint {
    @PostMapping("/preparations")
    fun prepareReturn(
        @RequestBody request: PrepareRequest,
        @RequestHeader("Idempotency-Key", required = false) idempotencyKey: String?,
    ): ResponseEntity<Preparation>
}
