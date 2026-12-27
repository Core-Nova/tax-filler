// GENERATED from contracts/openapi/tax-engine.yaml and contracts/service-calls.yaml by scripts/contract-clients.mjs.
// Do not edit: change the contract or the call map and run `pnpm contracts:clients`.
package bg.taxfiller.contracts.taxengine

import org.springframework.http.HttpHeaders
import org.springframework.http.MediaType
import org.springframework.web.client.RestClient
import org.springframework.web.client.RestClientException

/**
 * `POST /v1/{country}/{year}/payroll/declarations` of tax-engine (`buildPayrollDeclarations`).
 * Call map: accounting-payroll-rules.
 */
interface BuildPayrollDeclarationsApi {
    fun buildPayrollDeclarations(
        country: String,
        year: Int,
        request: PayrollDeclarationsInput,
        bearer: String,
    ): PayrollDeclarations
}

/**
 * `POST /v1/{country}/{year}/vat/returns/files` of tax-engine (`buildVatFiles`).
 * Call map: accounting-vat-rules.
 */
interface BuildVatFilesApi {
    fun buildVatFiles(
        country: String,
        year: Int,
        request: VatReturnInput,
        bearer: String,
    ): VatFiles
}

/**
 * `POST /v1/{country}/{year}/compute` of tax-engine (`compute`).
 * Call map: filing-engine.
 */
interface ComputeApi {
    fun compute(
        country: String,
        year: Int,
        request: CaseInput,
        bearer: String,
    ): Computation
}

/**
 * `POST /v1/{country}/{year}/payroll/civil-contracts/compute` of tax-engine (`computeCivilContract`).
 * Call map: accounting-payroll-rules.
 */
interface ComputeCivilContractApi {
    fun computeCivilContract(
        country: String,
        year: Int,
        request: CivilContractInput,
        bearer: String,
    ): CivilContractResult
}

/**
 * `POST /v1/{country}/{year}/corporate/return/compute` of tax-engine (`computeCorporateReturn`).
 * Call map: accounting-corporate-rules.
 */
interface ComputeCorporateReturnApi {
    fun computeCorporateReturn(
        country: String,
        year: Int,
        request: CorporateReturnInput,
        bearer: String,
    ): CorporateReturnResult
}

/**
 * `POST /v1/{country}/{year}/payroll/compute` of tax-engine (`computePayroll`).
 * Call map: accounting-payroll-rules.
 */
interface ComputePayrollApi {
    fun computePayroll(
        country: String,
        year: Int,
        request: PayrollInput,
        bearer: String,
    ): PayrollResult
}

/**
 * `POST /v1/{country}/{year}/vat/returns/compute` of tax-engine (`computeVatReturn`).
 * Call map: accounting-vat-rules.
 */
interface ComputeVatReturnApi {
    fun computeVatReturn(
        country: String,
        year: Int,
        request: VatReturnInput,
        bearer: String,
    ): VatReturn
}

/**
 * `GET /v1/{country}/{year}/documents/fields/{docType}` of tax-engine (`documentFields`).
 * Call map: filing-engine.
 */
interface DocumentFieldsApi {
    fun documentFields(
        country: String,
        year: Int,
        docType: String,
        bearer: String,
    ): DocumentFields
}

/**
 * `GET /v1/{country}/{year}/corporate/layout` of tax-engine (`getCorporateLayout`).
 * Call map: accounting-asset-rates.
 */
interface GetCorporateLayoutApi {
    fun getCorporateLayout(
        country: String,
        year: Int,
        bearer: String,
    ): CorporateLayout
}

/**
 * `GET /v1/{country}/{year}/deadlines` of tax-engine (`getDeadlines`).
 * Call map: filing-reminder-deadlines, filing-correction-windows, work-deadlines, work-deadlines-service.
 */
interface GetDeadlinesApi {
    fun getDeadlines(
        country: String,
        year: Int,
        bearer: String,
    ): Deadlines
}

/**
 * `GET /v1/{country}/{year}/payroll/layout` of tax-engine (`getPayrollLayout`).
 * Call map: accounting-payroll-rules.
 */
interface GetPayrollLayoutApi {
    fun getPayrollLayout(
        country: String,
        year: Int,
        bearer: String,
    ): PayrollLayout
}

/**
 * `GET /v1/jurisdictions` of tax-engine (`listJurisdictions`).
 * Call map: filing-jurisdictions.
 */
interface ListJurisdictionsApi {
    fun listJurisdictions(bearer: String): Jurisdictions
}

/**
 * `POST /v1/{country}/{year}/missing` of tax-engine (`missing`).
 * Call map: filing-engine.
 */
interface MissingApi {
    fun missing(
        country: String,
        year: Int,
        request: CaseInput,
        bearer: String,
    ): MissingResponse
}

/**
 * `POST /v1/{country}/{year}/interview/next` of tax-engine (`nextStep`).
 * Call map: filing-engine.
 */
interface NextStepApi {
    fun nextStep(
        country: String,
        year: Int,
        request: NextRequest,
        bearer: String,
    ): InterviewStep
}

/**
 * `POST /v1/{country}/{year}/vat/postings/propose` of tax-engine (`proposeVatPostings`).
 * Call map: accounting-vat-rules.
 */
interface ProposeVatPostingsApi {
    fun proposeVatPostings(
        country: String,
        year: Int,
        request: VatPostingRequest,
        bearer: String,
    ): VatPostingProposal
}

/**
 * `POST /v1/{country}/{year}/vat/files/read` of tax-engine (`readVatFiles`).
 * Call map: accounting-vat-rules.
 */
interface ReadVatFilesApi {
    fun readVatFiles(
        country: String,
        year: Int,
        request: VatReadRequest,
        bearer: String,
    ): VatReadResult
}

/**
 * `POST /v1/{country}/{year}/documents/required` of tax-engine (`requiredDocuments`).
 * Call map: filing-document-rules, filing-engine.
 */
interface RequiredDocumentsApi {
    fun requiredDocuments(
        country: String,
        year: Int,
        request: RequiredDocumentsRequest,
        bearer: String,
    ): RequiredDocumentsResponse
}

/**
 * `POST /v1/{country}/{year}/interview/validate` of tax-engine (`validateAnswer`).
 * Call map: filing-engine.
 */
interface ValidateAnswerApi {
    fun validateAnswer(
        country: String,
        year: Int,
        request: ValidateRequest,
        bearer: String,
    ): ValidateResponse
}

/**
 * tax-engine's operations that other services call (contracts/service-calls.yaml), over [http] (the
 * RestClient with tax-engine's base URL). Errors are Spring's RestClientException, as from any RestClient call.
 */
class TaxEngineRestClient(
    private val http: RestClient,
) : BuildPayrollDeclarationsApi,
    BuildVatFilesApi,
    ComputeApi,
    ComputeCivilContractApi,
    ComputeCorporateReturnApi,
    ComputePayrollApi,
    ComputeVatReturnApi,
    DocumentFieldsApi,
    GetCorporateLayoutApi,
    GetDeadlinesApi,
    GetPayrollLayoutApi,
    ListJurisdictionsApi,
    MissingApi,
    NextStepApi,
    ProposeVatPostingsApi,
    ReadVatFilesApi,
    RequiredDocumentsApi,
    ValidateAnswerApi {
    override fun buildPayrollDeclarations(
        country: String,
        year: Int,
        request: PayrollDeclarationsInput,
        bearer: String,
    ): PayrollDeclarations =
        http
            .post()
            .uri("/v1/{country}/{year}/payroll/declarations", country, year)
            .header(HttpHeaders.AUTHORIZATION, "Bearer $bearer")
            .contentType(MediaType.APPLICATION_JSON)
            .body(request)
            .retrieve()
            .body(PayrollDeclarations::class.java)
            ?: throw RestClientException("tax-engine buildPayrollDeclarations: empty answer")

    override fun buildVatFiles(
        country: String,
        year: Int,
        request: VatReturnInput,
        bearer: String,
    ): VatFiles =
        http
            .post()
            .uri("/v1/{country}/{year}/vat/returns/files", country, year)
            .header(HttpHeaders.AUTHORIZATION, "Bearer $bearer")
            .contentType(MediaType.APPLICATION_JSON)
            .body(request)
            .retrieve()
            .body(VatFiles::class.java)
            ?: throw RestClientException("tax-engine buildVatFiles: empty answer")

    override fun compute(
        country: String,
        year: Int,
        request: CaseInput,
        bearer: String,
    ): Computation =
        http
            .post()
            .uri("/v1/{country}/{year}/compute", country, year)
            .header(HttpHeaders.AUTHORIZATION, "Bearer $bearer")
            .contentType(MediaType.APPLICATION_JSON)
            .body(request)
            .retrieve()
            .body(Computation::class.java)
            ?: throw RestClientException("tax-engine compute: empty answer")

    override fun computeCivilContract(
        country: String,
        year: Int,
        request: CivilContractInput,
        bearer: String,
    ): CivilContractResult =
        http
            .post()
            .uri("/v1/{country}/{year}/payroll/civil-contracts/compute", country, year)
            .header(HttpHeaders.AUTHORIZATION, "Bearer $bearer")
            .contentType(MediaType.APPLICATION_JSON)
            .body(request)
            .retrieve()
            .body(CivilContractResult::class.java)
            ?: throw RestClientException("tax-engine computeCivilContract: empty answer")

    override fun computeCorporateReturn(
        country: String,
        year: Int,
        request: CorporateReturnInput,
        bearer: String,
    ): CorporateReturnResult =
        http
            .post()
            .uri("/v1/{country}/{year}/corporate/return/compute", country, year)
            .header(HttpHeaders.AUTHORIZATION, "Bearer $bearer")
            .contentType(MediaType.APPLICATION_JSON)
            .body(request)
            .retrieve()
            .body(CorporateReturnResult::class.java)
            ?: throw RestClientException("tax-engine computeCorporateReturn: empty answer")

    override fun computePayroll(
        country: String,
        year: Int,
        request: PayrollInput,
        bearer: String,
    ): PayrollResult =
        http
            .post()
            .uri("/v1/{country}/{year}/payroll/compute", country, year)
            .header(HttpHeaders.AUTHORIZATION, "Bearer $bearer")
            .contentType(MediaType.APPLICATION_JSON)
            .body(request)
            .retrieve()
            .body(PayrollResult::class.java)
            ?: throw RestClientException("tax-engine computePayroll: empty answer")

    override fun computeVatReturn(
        country: String,
        year: Int,
        request: VatReturnInput,
        bearer: String,
    ): VatReturn =
        http
            .post()
            .uri("/v1/{country}/{year}/vat/returns/compute", country, year)
            .header(HttpHeaders.AUTHORIZATION, "Bearer $bearer")
            .contentType(MediaType.APPLICATION_JSON)
            .body(request)
            .retrieve()
            .body(VatReturn::class.java)
            ?: throw RestClientException("tax-engine computeVatReturn: empty answer")

    override fun documentFields(
        country: String,
        year: Int,
        docType: String,
        bearer: String,
    ): DocumentFields =
        http
            .get()
            .uri("/v1/{country}/{year}/documents/fields/{docType}", country, year, docType)
            .header(HttpHeaders.AUTHORIZATION, "Bearer $bearer")
            .retrieve()
            .body(DocumentFields::class.java)
            ?: throw RestClientException("tax-engine documentFields: empty answer")

    override fun getCorporateLayout(
        country: String,
        year: Int,
        bearer: String,
    ): CorporateLayout =
        http
            .get()
            .uri("/v1/{country}/{year}/corporate/layout", country, year)
            .header(HttpHeaders.AUTHORIZATION, "Bearer $bearer")
            .retrieve()
            .body(CorporateLayout::class.java)
            ?: throw RestClientException("tax-engine getCorporateLayout: empty answer")

    override fun getDeadlines(
        country: String,
        year: Int,
        bearer: String,
    ): Deadlines =
        http
            .get()
            .uri("/v1/{country}/{year}/deadlines", country, year)
            .header(HttpHeaders.AUTHORIZATION, "Bearer $bearer")
            .retrieve()
            .body(Deadlines::class.java)
            ?: throw RestClientException("tax-engine getDeadlines: empty answer")

    override fun getPayrollLayout(
        country: String,
        year: Int,
        bearer: String,
    ): PayrollLayout =
        http
            .get()
            .uri("/v1/{country}/{year}/payroll/layout", country, year)
            .header(HttpHeaders.AUTHORIZATION, "Bearer $bearer")
            .retrieve()
            .body(PayrollLayout::class.java)
            ?: throw RestClientException("tax-engine getPayrollLayout: empty answer")

    override fun listJurisdictions(bearer: String): Jurisdictions =
        http
            .get()
            .uri("/v1/jurisdictions")
            .header(HttpHeaders.AUTHORIZATION, "Bearer $bearer")
            .retrieve()
            .body(Jurisdictions::class.java)
            ?: throw RestClientException("tax-engine listJurisdictions: empty answer")

    override fun missing(
        country: String,
        year: Int,
        request: CaseInput,
        bearer: String,
    ): MissingResponse =
        http
            .post()
            .uri("/v1/{country}/{year}/missing", country, year)
            .header(HttpHeaders.AUTHORIZATION, "Bearer $bearer")
            .contentType(MediaType.APPLICATION_JSON)
            .body(request)
            .retrieve()
            .body(MissingResponse::class.java)
            ?: throw RestClientException("tax-engine missing: empty answer")

    override fun nextStep(
        country: String,
        year: Int,
        request: NextRequest,
        bearer: String,
    ): InterviewStep =
        http
            .post()
            .uri("/v1/{country}/{year}/interview/next", country, year)
            .header(HttpHeaders.AUTHORIZATION, "Bearer $bearer")
            .contentType(MediaType.APPLICATION_JSON)
            .body(request)
            .retrieve()
            .body(InterviewStep::class.java)
            ?: throw RestClientException("tax-engine nextStep: empty answer")

    override fun proposeVatPostings(
        country: String,
        year: Int,
        request: VatPostingRequest,
        bearer: String,
    ): VatPostingProposal =
        http
            .post()
            .uri("/v1/{country}/{year}/vat/postings/propose", country, year)
            .header(HttpHeaders.AUTHORIZATION, "Bearer $bearer")
            .contentType(MediaType.APPLICATION_JSON)
            .body(request)
            .retrieve()
            .body(VatPostingProposal::class.java)
            ?: throw RestClientException("tax-engine proposeVatPostings: empty answer")

    override fun readVatFiles(
        country: String,
        year: Int,
        request: VatReadRequest,
        bearer: String,
    ): VatReadResult =
        http
            .post()
            .uri("/v1/{country}/{year}/vat/files/read", country, year)
            .header(HttpHeaders.AUTHORIZATION, "Bearer $bearer")
            .contentType(MediaType.APPLICATION_JSON)
            .body(request)
            .retrieve()
            .body(VatReadResult::class.java)
            ?: throw RestClientException("tax-engine readVatFiles: empty answer")

    override fun requiredDocuments(
        country: String,
        year: Int,
        request: RequiredDocumentsRequest,
        bearer: String,
    ): RequiredDocumentsResponse =
        http
            .post()
            .uri("/v1/{country}/{year}/documents/required", country, year)
            .header(HttpHeaders.AUTHORIZATION, "Bearer $bearer")
            .contentType(MediaType.APPLICATION_JSON)
            .body(request)
            .retrieve()
            .body(RequiredDocumentsResponse::class.java)
            ?: throw RestClientException("tax-engine requiredDocuments: empty answer")

    override fun validateAnswer(
        country: String,
        year: Int,
        request: ValidateRequest,
        bearer: String,
    ): ValidateResponse =
        http
            .post()
            .uri("/v1/{country}/{year}/interview/validate", country, year)
            .header(HttpHeaders.AUTHORIZATION, "Bearer $bearer")
            .contentType(MediaType.APPLICATION_JSON)
            .body(request)
            .retrieve()
            .body(ValidateResponse::class.java)
            ?: throw RestClientException("tax-engine validateAnswer: empty answer")
}
