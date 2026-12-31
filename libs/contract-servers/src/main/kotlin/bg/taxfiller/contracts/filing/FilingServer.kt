// GENERATED from contracts/openapi/filing.yaml by scripts/contract-servers.mjs.
// Do not edit: change the contract and run `pnpm contracts:servers`.
package bg.taxfiller.contracts.filing

import org.springframework.http.HttpStatus
import org.springframework.web.bind.annotation.DeleteMapping
import org.springframework.web.bind.annotation.GetMapping
import org.springframework.web.bind.annotation.PathVariable
import org.springframework.web.bind.annotation.PostMapping
import org.springframework.web.bind.annotation.PutMapping
import org.springframework.web.bind.annotation.RequestBody
import org.springframework.web.bind.annotation.RequestHeader
import org.springframework.web.bind.annotation.RequestParam
import org.springframework.web.bind.annotation.ResponseStatus
import java.util.UUID

// Not generated (implement these by hand):
//   GET /actuator/health/liveness (healthLive): outside /v1 (framework or @Unversioned)
//   GET /version (version): outside /v1 (framework or @Unversioned)

/** `POST /v1/cases/{id}/document-requests/{requestId}/cancel` of filing-service (`cancelDocumentRequest`). */
interface CancelDocumentRequestEndpoint {
    @PostMapping("/cases/{id}/document-requests/{requestId}/cancel")
    fun cancelDocumentRequest(
        @PathVariable("id") id: UUID,
        @PathVariable("requestId") requestId: UUID,
    ): DocumentRequest
}

/** `GET /v1/cases/{id}/versions/{from}/compare/{to}` of filing-service (`compareCaseVersions`). */
interface CompareCaseVersionsEndpoint {
    @GetMapping("/cases/{id}/versions/{from}/compare/{to}")
    fun compareCaseVersions(
        @PathVariable("id") id: UUID,
        @PathVariable("from") from: Int,
        @PathVariable("to") to: Int,
    ): VersionComparison
}

/** `POST /v1/cases/{id}/proposals/confirm-many` of filing-service (`confirmManyProposals`). */
interface ConfirmManyProposalsEndpoint {
    @PostMapping("/cases/{id}/proposals/confirm-many")
    fun confirmManyProposals(
        @PathVariable("id") id: UUID,
        @RequestBody request: ConfirmManyProposalsRequest,
        @RequestHeader("If-Match", required = false) ifMatch: String?,
    ): ConfirmManyResult
}

/** `POST /v1/cases/{id}/proposals/{documentId}/confirm` of filing-service (`confirmProposal`). */
interface ConfirmProposalEndpoint {
    @PostMapping("/cases/{id}/proposals/{documentId}/confirm")
    fun confirmProposal(
        @PathVariable("id") id: UUID,
        @PathVariable("documentId") documentId: UUID,
        @RequestBody request: ConfirmRequest,
        @RequestHeader("If-Match", required = false) ifMatch: String?,
    ): Items
}

/** `POST /v1/cases` of filing-service (`createCase`). */
interface CreateCaseEndpoint {
    @PostMapping("/cases")
    fun createCase(
        @RequestBody request: CreateCaseRequest,
    ): Case
}

/** `POST /v1/cases/{id}/document-requests` of filing-service (`createDocumentRequest`). */
interface CreateDocumentRequestEndpoint {
    @PostMapping("/cases/{id}/document-requests")
    @ResponseStatus(HttpStatus.CREATED)
    fun createDocumentRequest(
        @PathVariable("id") id: UUID,
        @RequestBody request: DocumentRequestCreate,
    ): DocumentRequest
}

/** `POST /v1/cases/firm-client` of filing-service (`createFirmClientCase`). */
interface CreateFirmClientCaseEndpoint {
    @PostMapping("/cases/firm-client")
    @ResponseStatus(HttpStatus.CREATED)
    fun createFirmClientCase(
        @RequestBody request: FirmClientCaseRequest,
    ): Case
}

/** `POST /v1/approval-link/decision` of filing-service (`decideApprovalLink`). */
interface DecideApprovalLinkEndpoint {
    @PostMapping("/approval-link/decision")
    fun decideApprovalLink(
        @RequestBody request: LinkDecisionRequest,
        @RequestHeader("X-Approval-Token", required = false) xApprovalToken: String?,
    ): LinkDecision
}

/** `DELETE /v1/cases/{id}` of filing-service (`deleteCase`). */
interface DeleteCaseEndpoint {
    @DeleteMapping("/cases/{id}")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    fun deleteCase(
        @PathVariable("id") id: UUID,
        @RequestHeader("If-Match", required = false) ifMatch: String?,
    )
}

/** `POST /v1/cases/{id}/document-requests/{requestId}/items/{itemId}/dismiss` of filing-service (`dismissDocumentRequestItem`). */
interface DismissDocumentRequestItemEndpoint {
    @PostMapping("/cases/{id}/document-requests/{requestId}/items/{itemId}/dismiss")
    fun dismissDocumentRequestItem(
        @PathVariable("id") id: UUID,
        @PathVariable("requestId") requestId: UUID,
        @PathVariable("itemId") itemId: UUID,
        @RequestBody request: DismissRequestItem,
    ): DocumentRequest
}

/** `GET /v1/cases/{id}/documents/fields/{docType}` of filing-service (`documentFields`). */
interface DocumentFieldsEndpoint {
    @GetMapping("/cases/{id}/documents/fields/{docType}")
    fun documentFields(
        @PathVariable("id") id: UUID,
        @PathVariable("docType") docType: String,
    ): DocumentFields
}

/** `POST /v1/cases/{id}/documents/{documentId}/manual` of filing-service (`enterDocumentManually`). */
interface EnterDocumentManuallyEndpoint {
    @PostMapping("/cases/{id}/documents/{documentId}/manual")
    fun enterDocumentManually(
        @PathVariable("id") id: UUID,
        @PathVariable("documentId") documentId: UUID,
        @RequestBody request: ManualRequest,
        @RequestHeader("If-Match", required = false) ifMatch: String?,
    ): Items
}

/** `GET /v1/users/me/export` of filing-service (`exportMyCases`). */
interface ExportMyCasesEndpoint {
    @GetMapping("/users/me/export")
    fun exportMyCases(): FilingExport
}

/** `GET /v1/approval-link/case` of filing-service (`getApprovalLinkCase`). */
interface GetApprovalLinkCaseEndpoint {
    @GetMapping("/approval-link/case")
    fun getApprovalLinkCase(
        @RequestHeader("X-Approval-Token", required = false) xApprovalToken: String?,
    ): LinkCase
}

/** `GET /v1/cases/{id}` of filing-service (`getCase`). */
interface GetCaseEndpoint {
    @GetMapping("/cases/{id}")
    fun getCase(
        @PathVariable("id") id: UUID,
    ): Case
}

/** `GET /v1/cases/{id}/history` of filing-service (`getCaseHistory`). */
interface GetCaseHistoryEndpoint {
    @GetMapping("/cases/{id}/history")
    fun getCaseHistory(
        @PathVariable("id") id: UUID,
    ): CaseTimeline
}

/** `GET /v1/cases/{id}/progress` of filing-service (`getCaseProgress`). */
interface GetCaseProgressEndpoint {
    @GetMapping("/cases/{id}/progress")
    fun getCaseProgress(
        @PathVariable("id") id: UUID,
    ): CaseProgress
}

/** `GET /v1/cases/{id}/details/children` of filing-service (`getChildrenDeclaration`). */
interface GetChildrenDeclarationEndpoint {
    @GetMapping("/cases/{id}/details/children")
    fun getChildrenDeclaration(
        @PathVariable("id") id: UUID,
    ): ChildrenDeclaration
}

/** `GET /v1/cases/{id}/computation` of filing-service (`getComputation`). */
interface GetComputationEndpoint {
    @GetMapping("/cases/{id}/computation")
    fun getComputation(
        @PathVariable("id") id: UUID,
    ): ComputationResponse
}

/** `GET /v1/cases/{id}/correction` of filing-service (`getCorrectionState`). */
interface GetCorrectionStateEndpoint {
    @GetMapping("/cases/{id}/correction")
    fun getCorrectionState(
        @PathVariable("id") id: UUID,
    ): CorrectionState
}

/** `GET /v1/cases/{id}/details` of filing-service (`getDetails`). */
interface GetDetailsEndpoint {
    @GetMapping("/cases/{id}/details")
    fun getDetails(
        @PathVariable("id") id: UUID,
        @RequestParam("reveal", required = false) reveal: String?,
    ): DetailsResponse
}

/** `GET /v1/cases/{id}/documents/{documentId}/values` of filing-service (`getDocumentValues`). */
interface GetDocumentValuesEndpoint {
    @GetMapping("/cases/{id}/documents/{documentId}/values")
    fun getDocumentValues(
        @PathVariable("id") id: UUID,
        @PathVariable("documentId") documentId: UUID,
    ): DocumentValues
}

/** `GET /v1/cases/{id}/interview` of filing-service (`getInterview`). */
interface GetInterviewEndpoint {
    @GetMapping("/cases/{id}/interview")
    fun getInterview(
        @PathVariable("id") id: UUID,
        @RequestParam("at", required = false) at: String?,
        @RequestParam("view", required = false) view: String?,
    ): InterviewResponse
}

/** `GET /v1/cases/{id}/missing` of filing-service (`getMissing`). */
interface GetMissingEndpoint {
    @GetMapping("/cases/{id}/missing")
    fun getMissing(
        @PathVariable("id") id: UUID,
    ): MissingResponse
}

/** `GET /v1/cases/{id}/proposals/{documentId}` of filing-service (`getProposal`). */
interface GetProposalEndpoint {
    @GetMapping("/cases/{id}/proposals/{documentId}")
    fun getProposal(
        @PathVariable("id") id: UUID,
        @PathVariable("documentId") documentId: UUID,
    ): Proposal
}

/** `GET /v1/cases/{id}/summary` of filing-service (`getReturnSummary`). */
interface GetReturnSummaryEndpoint {
    @GetMapping("/cases/{id}/summary")
    fun getReturnSummary(
        @PathVariable("id") id: UUID,
    ): ReturnSummary
}

/** `GET /v1/cases/{id}/answers` of filing-service (`getStoredAnswers`). */
interface GetStoredAnswersEndpoint {
    @GetMapping("/cases/{id}/answers")
    fun getStoredAnswers(
        @PathVariable("id") id: UUID,
    ): GetStoredAnswersResponse
}

/** `GET /v1/cases/{id}/documents` of filing-service (`listCaseDocuments`). */
interface ListCaseDocumentsEndpoint {
    @GetMapping("/cases/{id}/documents")
    fun listCaseDocuments(
        @PathVariable("id") id: UUID,
    ): ListCaseDocumentsResponse
}

/** `GET /v1/cases` of filing-service (`listCases`). */
interface ListCasesEndpoint {
    @GetMapping("/cases")
    fun listCases(): List<Case>
}

/** `GET /v1/cases/{id}/document-requests` of filing-service (`listDocumentRequests`). */
interface ListDocumentRequestsEndpoint {
    @GetMapping("/cases/{id}/document-requests")
    fun listDocumentRequests(
        @PathVariable("id") id: UUID,
    ): DocumentRequestList
}

/** `POST /v1/cases/{id}/paid-note` of filing-service (`notePaid`). */
interface NotePaidEndpoint {
    @PostMapping("/cases/{id}/paid-note")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    fun notePaid(
        @PathVariable("id") id: UUID,
        @RequestBody request: PaidNoteRequest,
    )
}

/** `PUT /v1/cases/{id}/documents/{documentId}/placement` of filing-service (`placeDocument`). */
interface PlaceDocumentEndpoint {
    @PutMapping("/cases/{id}/documents/{documentId}/placement")
    fun placeDocument(
        @PathVariable("id") id: UUID,
        @PathVariable("documentId") documentId: UUID,
        @RequestBody request: PlacementRequest,
    ): DocumentPlacement
}

/** `PUT /v1/cases/{id}/answers/{key}` of filing-service (`putAnswer`). */
interface PutAnswerEndpoint {
    @PutMapping("/cases/{id}/answers/{key}")
    fun putAnswer(
        @PathVariable("id") id: UUID,
        @PathVariable("key") key: String,
        @RequestBody request: AnswerRequest,
        @RequestParam("view", required = false) view: String?,
        @RequestHeader("If-Match", required = false) ifMatch: String?,
    ): InterviewResponse
}

/** `PUT /v1/cases/{id}/details` of filing-service (`putDetails`). */
interface PutDetailsEndpoint {
    @PutMapping("/cases/{id}/details")
    fun putDetails(
        @PathVariable("id") id: UUID,
        @RequestBody request: PutDetailsRequest,
        @RequestHeader("If-Match", required = false) ifMatch: String?,
    ): DetailsResponse
}

/** `DELETE /v1/cases/{id}/documents/{documentId}` of filing-service (`removeDocument`). */
interface RemoveDocumentEndpoint {
    @DeleteMapping("/cases/{id}/documents/{documentId}")
    fun removeDocument(
        @PathVariable("id") id: UUID,
        @PathVariable("documentId") documentId: UUID,
        @RequestHeader("If-Match", required = false) ifMatch: String?,
    ): Case
}

/** `GET /v1/cases/{id}/documents/required` of filing-service (`requiredDocuments`). */
interface RequiredDocumentsEndpoint {
    @GetMapping("/cases/{id}/documents/required")
    fun requiredDocuments(
        @PathVariable("id") id: UUID,
    ): RequiredDocumentsResponse
}

/** `POST /v1/cases/{id}/restore` of filing-service (`restoreCaseVersion`). */
interface RestoreCaseVersionEndpoint {
    @PostMapping("/cases/{id}/restore")
    fun restoreCaseVersion(
        @PathVariable("id") id: UUID,
        @RequestBody request: RestoreRequest,
        @RequestHeader("If-Match", required = false) ifMatch: String?,
    ): RestoreResponse
}

/** `POST /v1/cases/{id}/corrections` of filing-service (`startCorrection`). */
interface StartCorrectionEndpoint {
    @PostMapping("/cases/{id}/corrections")
    @ResponseStatus(HttpStatus.CREATED)
    fun startCorrection(
        @PathVariable("id") id: UUID,
    ): Case
}

/** `POST /v1/cases/{id}/submit` of filing-service (`submitQuestionnaire`). */
interface SubmitQuestionnaireEndpoint {
    @PostMapping("/cases/{id}/submit")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    fun submitQuestionnaire(
        @PathVariable("id") id: UUID,
    )
}

/** `POST /v1/cases/{id}/transitions` of filing-service (`transitionCase`). */
interface TransitionCaseEndpoint {
    @PostMapping("/cases/{id}/transitions")
    fun transitionCase(
        @PathVariable("id") id: UUID,
        @RequestBody request: TransitionRequest,
        @RequestHeader("If-Match", required = false) ifMatch: String?,
    ): Case
}
