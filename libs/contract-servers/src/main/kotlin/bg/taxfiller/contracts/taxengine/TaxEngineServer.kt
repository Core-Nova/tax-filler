// GENERATED from contracts/openapi/tax-engine.yaml by scripts/contract-servers.mjs.
// Do not edit: change the contract and run `pnpm contracts:servers`.
package bg.taxfiller.contracts.taxengine

import org.springframework.format.annotation.DateTimeFormat
import org.springframework.http.HttpStatus
import org.springframework.http.ResponseEntity
import org.springframework.web.bind.annotation.GetMapping
import org.springframework.web.bind.annotation.PathVariable
import org.springframework.web.bind.annotation.PostMapping
import org.springframework.web.bind.annotation.RequestBody
import org.springframework.web.bind.annotation.RequestParam
import org.springframework.web.bind.annotation.ResponseStatus
import java.time.LocalDate
import java.util.UUID

// Not generated (implement these by hand):
//   GET /actuator/health/liveness (healthLive): outside /v1 (framework or @Unversioned)
//   GET /version (version): outside /v1 (framework or @Unversioned)

/** `POST /v1/admin/packs/changes/{changeId}/approve` of tax-engine (`approvePackChange`). */
interface ApprovePackChangeEndpoint {
    @PostMapping("/admin/packs/changes/{changeId}/approve")
    fun approvePackChange(
        @PathVariable("changeId") changeId: UUID,
    ): PackChange
}

/** `POST /v1/{country}/{year}/payroll/declarations` of tax-engine (`buildPayrollDeclarations`). */
interface BuildPayrollDeclarationsEndpoint {
    @PostMapping("/{country}/{year}/payroll/declarations")
    fun buildPayrollDeclarations(
        @PathVariable("country") country: String,
        @PathVariable("year") year: Int,
        @RequestBody request: PayrollDeclarationsInput,
    ): PayrollDeclarations
}

/** `POST /v1/{country}/{year}/vat/returns/files` of tax-engine (`buildVatFiles`). */
interface BuildVatFilesEndpoint {
    @PostMapping("/{country}/{year}/vat/returns/files")
    fun buildVatFiles(
        @PathVariable("country") country: String,
        @PathVariable("year") year: Int,
        @RequestBody request: VatReturnInput,
    ): VatFiles
}

/** `POST /v1/{country}/{year}/compute` of tax-engine (`compute`). */
interface ComputeEndpoint {
    @PostMapping("/{country}/{year}/compute")
    fun compute(
        @PathVariable("country") country: String,
        @PathVariable("year") year: Int,
        @RequestBody request: CaseInput,
    ): Computation
}

/** `POST /v1/{country}/{year}/advance-tax/compute` of tax-engine (`computeAdvanceTax`). */
interface ComputeAdvanceTaxEndpoint {
    @PostMapping("/{country}/{year}/advance-tax/compute")
    fun computeAdvanceTax(
        @PathVariable("country") country: String,
        @PathVariable("year") year: Int,
        @RequestBody request: AdvanceTaxInput,
    ): AdvanceTaxResult
}

/** `POST /v1/{country}/{year}/payroll/civil-contracts/compute` of tax-engine (`computeCivilContract`). */
interface ComputeCivilContractEndpoint {
    @PostMapping("/{country}/{year}/payroll/civil-contracts/compute")
    fun computeCivilContract(
        @PathVariable("country") country: String,
        @PathVariable("year") year: Int,
        @RequestBody request: CivilContractInput,
    ): CivilContractResult
}

/** `POST /v1/{country}/{year}/corporate/advances/compute` of tax-engine (`computeCorporateAdvances`). */
interface ComputeCorporateAdvancesEndpoint {
    @PostMapping("/{country}/{year}/corporate/advances/compute")
    fun computeCorporateAdvances(
        @PathVariable("country") country: String,
        @PathVariable("year") year: Int,
        @RequestBody request: CorporateAdvancesInput,
    ): CorporateAdvancesResult
}

/** `POST /v1/{country}/{year}/corporate/return/compute` of tax-engine (`computeCorporateReturn`). */
interface ComputeCorporateReturnEndpoint {
    @PostMapping("/{country}/{year}/corporate/return/compute")
    fun computeCorporateReturn(
        @PathVariable("country") country: String,
        @PathVariable("year") year: Int,
        @RequestBody request: CorporateReturnInput,
    ): CorporateReturnResult
}

/** `POST /v1/{country}/{year}/corporate/size/compute` of tax-engine (`computeCorporateSize`). */
interface ComputeCorporateSizeEndpoint {
    @PostMapping("/{country}/{year}/corporate/size/compute")
    fun computeCorporateSize(
        @PathVariable("country") country: String,
        @PathVariable("year") year: Int,
        @RequestBody request: CorporateSizeInput,
    ): CorporateSizeResult
}

/** `POST /v1/{country}/{year}/corporate/withholding/compute` of tax-engine (`computeCorporateWithholding`). */
interface ComputeCorporateWithholdingEndpoint {
    @PostMapping("/{country}/{year}/corporate/withholding/compute")
    fun computeCorporateWithholding(
        @PathVariable("country") country: String,
        @PathVariable("year") year: Int,
        @RequestBody request: CorporateWithholdingInput,
    ): CorporateWithholdingResult
}

/** `POST /v1/{country}/{year}/payroll/compute` of tax-engine (`computePayroll`). */
interface ComputePayrollEndpoint {
    @PostMapping("/{country}/{year}/payroll/compute")
    fun computePayroll(
        @PathVariable("country") country: String,
        @PathVariable("year") year: Int,
        @RequestBody request: PayrollInput,
    ): PayrollResult
}

/** `POST /v1/{country}/{year}/vat/returns/compute` of tax-engine (`computeVatReturn`). */
interface ComputeVatReturnEndpoint {
    @PostMapping("/{country}/{year}/vat/returns/compute")
    fun computeVatReturn(
        @PathVariable("country") country: String,
        @PathVariable("year") year: Int,
        @RequestBody request: VatReturnInput,
    ): VatReturn
}

/** `GET /v1/{country}/{year}/documents/fields/{docType}` of tax-engine (`documentFields`). */
interface DocumentFieldsEndpoint {
    @GetMapping("/{country}/{year}/documents/fields/{docType}")
    fun documentFields(
        @PathVariable("country") country: String,
        @PathVariable("year") year: Int,
        @PathVariable("docType") docType: String,
    ): DocumentFields
}

/** `POST /v1/estimate` of tax-engine (`estimate`). */
interface EstimateEndpoint {
    @PostMapping("/estimate")
    fun estimate(
        @RequestBody request: EstimateInput,
    ): EstimateResponse
}

/** `GET /v1/{country}/{year}/advance-tax/layout` of tax-engine (`getAdvanceTaxLayout`). */
interface GetAdvanceTaxLayoutEndpoint {
    @GetMapping("/{country}/{year}/advance-tax/layout")
    fun getAdvanceTaxLayout(
        @PathVariable("country") country: String,
        @PathVariable("year") year: Int,
    ): AdvanceTaxLayout
}

/** `GET /v1/{country}/{year}/corporate/layout` of tax-engine (`getCorporateLayout`). */
interface GetCorporateLayoutEndpoint {
    @GetMapping("/{country}/{year}/corporate/layout")
    fun getCorporateLayout(
        @PathVariable("country") country: String,
        @PathVariable("year") year: Int,
    ): CorporateLayout
}

/** `GET /v1/{country}/{year}/deadlines` of tax-engine (`getDeadlines`). */
interface GetDeadlinesEndpoint {
    @GetMapping("/{country}/{year}/deadlines")
    fun getDeadlines(
        @PathVariable("country") country: String,
        @PathVariable("year") year: Int,
    ): Deadlines
}

/** `GET /v1/{country}/{year}/deadlines/events/{ruleKey}` of tax-engine (`getEventTerm`). */
interface GetEventTermEndpoint {
    @GetMapping("/{country}/{year}/deadlines/events/{ruleKey}")
    fun getEventTerm(
        @PathVariable("country") country: String,
        @PathVariable("year") year: Int,
        @PathVariable("ruleKey") ruleKey: String,
        @RequestParam("date") @DateTimeFormat(iso = DateTimeFormat.ISO.DATE) date: LocalDate,
    ): EventTerm
}

/** `GET /v1/{country}/{year}/obligation-questions` of tax-engine (`getObligationQuestions`). */
interface GetObligationQuestionsEndpoint {
    @GetMapping("/{country}/{year}/obligation-questions")
    fun getObligationQuestions(
        @PathVariable("country") country: String,
        @PathVariable("year") year: Int,
    ): ObligationQuestions
}

/** `GET /v1/{country}/{year}/details` of tax-engine (`getPackDetails`). */
interface GetPackDetailsEndpoint {
    @GetMapping("/{country}/{year}/details")
    fun getPackDetails(
        @PathVariable("country") country: String,
        @PathVariable("year") year: Int,
    ): PackDetails
}

/** `GET /v1/{country}/{year}/pack` of tax-engine (`getPackHeader`). */
interface GetPackHeaderEndpoint {
    @GetMapping("/{country}/{year}/pack")
    fun getPackHeader(
        @PathVariable("country") country: String,
        @PathVariable("year") year: Int,
    ): PackHeader
}

/** `GET /v1/admin/packs` of tax-engine (`getPackRegistry`). */
interface GetPackRegistryEndpoint {
    @GetMapping("/admin/packs")
    fun getPackRegistry(): PackRegistry
}

/** `GET /v1/{country}/{year}/ui` of tax-engine (`getPackUi`). */
interface GetPackUiEndpoint {
    @GetMapping("/{country}/{year}/ui")
    fun getPackUi(
        @PathVariable("country") country: String,
        @PathVariable("year") year: Int,
    ): PackUi
}

/** `GET /v1/{country}/{year}/payment` of tax-engine (`getPayment`). */
interface GetPaymentEndpoint {
    @GetMapping("/{country}/{year}/payment")
    fun getPayment(
        @PathVariable("country") country: String,
        @PathVariable("year") year: Int,
    ): Payment
}

/** `GET /v1/{country}/{year}/payroll/layout` of tax-engine (`getPayrollLayout`). */
interface GetPayrollLayoutEndpoint {
    @GetMapping("/{country}/{year}/payroll/layout")
    fun getPayrollLayout(
        @PathVariable("country") country: String,
        @PathVariable("year") year: Int,
    ): PayrollLayout
}

/** `POST /v1/{country}/{year}/obligations` of tax-engine (`getPersonObligations`). */
interface GetPersonObligationsEndpoint {
    @PostMapping("/{country}/{year}/obligations")
    fun getPersonObligations(
        @PathVariable("country") country: String,
        @PathVariable("year") year: Int,
        @RequestBody request: PersonObligationsRequest,
    ): PersonObligations
}

/** `GET /v1/{country}/{year}/questions` of tax-engine (`getRulePack`). */
interface GetRulePackEndpoint {
    @GetMapping("/{country}/{year}/questions")
    fun getRulePack(
        @PathVariable("country") country: String,
        @PathVariable("year") year: Int,
    ): RulePack
}

/** `GET /v1/{country}/{year}/vat/layout` of tax-engine (`getVatLayout`). */
interface GetVatLayoutEndpoint {
    @GetMapping("/{country}/{year}/vat/layout")
    fun getVatLayout(
        @PathVariable("country") country: String,
        @PathVariable("year") year: Int,
    ): VatLayout
}

/** `POST /v1/{year}/compute` of tax-engine (`legacyCompute`). */
interface LegacyComputeEndpoint {
    @PostMapping("/{year}/compute")
    fun legacyCompute(
        @PathVariable("year") year: Int,
        @RequestBody request: CaseInput,
    ): ResponseEntity<Computation>
}

/** `GET /v1/{year}/documents/fields/{docType}` of tax-engine (`legacyDocumentFields`). */
interface LegacyDocumentFieldsEndpoint {
    @GetMapping("/{year}/documents/fields/{docType}")
    fun legacyDocumentFields(
        @PathVariable("year") year: Int,
        @PathVariable("docType") docType: String,
    ): ResponseEntity<DocumentFields>
}

/** `GET /v1/{year}/deadlines` of tax-engine (`legacyGetDeadlines`). */
interface LegacyGetDeadlinesEndpoint {
    @GetMapping("/{year}/deadlines")
    fun legacyGetDeadlines(
        @PathVariable("year") year: Int,
    ): ResponseEntity<Deadlines>
}

/** `GET /v1/{year}/questions` of tax-engine (`legacyGetRulePack`). */
interface LegacyGetRulePackEndpoint {
    @GetMapping("/{year}/questions")
    fun legacyGetRulePack(
        @PathVariable("year") year: Int,
    ): ResponseEntity<RulePack>
}

/** `POST /v1/{year}/missing` of tax-engine (`legacyMissing`). */
interface LegacyMissingEndpoint {
    @PostMapping("/{year}/missing")
    fun legacyMissing(
        @PathVariable("year") year: Int,
        @RequestBody request: CaseInput,
    ): ResponseEntity<LegacyMissingResponse>
}

/** `POST /v1/{year}/interview/next` of tax-engine (`legacyNextStep`). */
interface LegacyNextStepEndpoint {
    @PostMapping("/{year}/interview/next")
    fun legacyNextStep(
        @PathVariable("year") year: Int,
        @RequestBody request: NextRequest,
    ): ResponseEntity<InterviewStep>
}

/** `POST /v1/{year}/documents/required` of tax-engine (`legacyRequiredDocuments`). */
interface LegacyRequiredDocumentsEndpoint {
    @PostMapping("/{year}/documents/required")
    fun legacyRequiredDocuments(
        @PathVariable("year") year: Int,
        @RequestBody request: RequiredDocumentsRequest,
    ): ResponseEntity<LegacyRequiredDocumentsResponse>
}

/** `POST /v1/{year}/interview/validate` of tax-engine (`legacyValidateAnswer`). */
interface LegacyValidateAnswerEndpoint {
    @PostMapping("/{year}/interview/validate")
    fun legacyValidateAnswer(
        @PathVariable("year") year: Int,
        @RequestBody request: ValidateRequest,
    ): ResponseEntity<ValidateResponse>
}

/** `POST /v1/{year}/validate` of tax-engine (`legacyValidateCase`). */
interface LegacyValidateCaseEndpoint {
    @PostMapping("/{year}/validate")
    fun legacyValidateCase(
        @PathVariable("year") year: Int,
        @RequestBody request: CaseInput,
    ): ResponseEntity<LegacyValidateCaseResponse>
}

/** `GET /v1/jurisdictions` of tax-engine (`listJurisdictions`). */
interface ListJurisdictionsEndpoint {
    @GetMapping("/jurisdictions")
    fun listJurisdictions(): Jurisdictions
}

/** `POST /v1/{country}/{year}/missing` of tax-engine (`missing`). */
interface MissingEndpoint {
    @PostMapping("/{country}/{year}/missing")
    fun missing(
        @PathVariable("country") country: String,
        @PathVariable("year") year: Int,
        @RequestBody request: CaseInput,
    ): MissingResponse
}

/** `POST /v1/{country}/{year}/interview/next` of tax-engine (`nextStep`). */
interface NextStepEndpoint {
    @PostMapping("/{country}/{year}/interview/next")
    fun nextStep(
        @PathVariable("country") country: String,
        @PathVariable("year") year: Int,
        @RequestBody request: NextRequest,
    ): InterviewStep
}

/** `POST /v1/{country}/{year}/vat/postings/propose` of tax-engine (`proposeVatPostings`). */
interface ProposeVatPostingsEndpoint {
    @PostMapping("/{country}/{year}/vat/postings/propose")
    fun proposeVatPostings(
        @PathVariable("country") country: String,
        @PathVariable("year") year: Int,
        @RequestBody request: VatPostingRequest,
    ): VatPostingProposal
}

/** `POST /v1/admin/packs/releases` of tax-engine (`publishReleasedPack`). */
interface PublishReleasedPackEndpoint {
    @PostMapping("/admin/packs/releases")
    @ResponseStatus(HttpStatus.CREATED)
    fun publishReleasedPack(
        @RequestBody request: PublishReleasedRequest,
    ): PackChange
}

/** `POST /v1/admin/packs/uploads` of tax-engine (`publishUploadedPack`). */
interface PublishUploadedPackEndpoint {
    @PostMapping("/admin/packs/uploads")
    @ResponseStatus(HttpStatus.CREATED)
    fun publishUploadedPack(
        @RequestBody request: PublishUploadRequest,
    ): PackChange
}

/** `POST /v1/{country}/{year}/vat/files/read` of tax-engine (`readVatFiles`). */
interface ReadVatFilesEndpoint {
    @PostMapping("/{country}/{year}/vat/files/read")
    fun readVatFiles(
        @PathVariable("country") country: String,
        @PathVariable("year") year: Int,
        @RequestBody request: VatReadRequest,
    ): VatReadResult
}

/** `POST /v1/admin/packs/changes/{changeId}/reject` of tax-engine (`rejectPackChange`). */
interface RejectPackChangeEndpoint {
    @PostMapping("/admin/packs/changes/{changeId}/reject")
    fun rejectPackChange(
        @PathVariable("changeId") changeId: UUID,
    ): PackChange
}

/** `POST /v1/admin/packs/{packId}/status` of tax-engine (`requestPackStatus`). */
interface RequestPackStatusEndpoint {
    @PostMapping("/admin/packs/{packId}/status")
    @ResponseStatus(HttpStatus.CREATED)
    fun requestPackStatus(
        @PathVariable("packId") packId: UUID,
        @RequestBody request: StatusChangeRequest,
    ): PackChange
}

/** `POST /v1/{country}/{year}/documents/required` of tax-engine (`requiredDocuments`). */
interface RequiredDocumentsEndpoint {
    @PostMapping("/{country}/{year}/documents/required")
    fun requiredDocuments(
        @PathVariable("country") country: String,
        @PathVariable("year") year: Int,
        @RequestBody request: RequiredDocumentsRequest,
    ): RequiredDocumentsResponse
}

/** `POST /v1/{country}/{year}/carryover` of tax-engine (`suggestCarryOver`). */
interface SuggestCarryOverEndpoint {
    @PostMapping("/{country}/{year}/carryover")
    fun suggestCarryOver(
        @PathVariable("country") country: String,
        @PathVariable("year") year: Int,
        @RequestBody request: CarryOverRequest,
    ): CarryOverResponse
}

/** `POST /v1/{country}/{year}/interview/validate` of tax-engine (`validateAnswer`). */
interface ValidateAnswerEndpoint {
    @PostMapping("/{country}/{year}/interview/validate")
    fun validateAnswer(
        @PathVariable("country") country: String,
        @PathVariable("year") year: Int,
        @RequestBody request: ValidateRequest,
    ): ValidateResponse
}

/** `POST /v1/{country}/{year}/validate` of tax-engine (`validateCase`). */
interface ValidateCaseEndpoint {
    @PostMapping("/{country}/{year}/validate")
    fun validateCase(
        @PathVariable("country") country: String,
        @PathVariable("year") year: Int,
        @RequestBody request: CaseInput,
    ): ValidateCaseResponse
}
