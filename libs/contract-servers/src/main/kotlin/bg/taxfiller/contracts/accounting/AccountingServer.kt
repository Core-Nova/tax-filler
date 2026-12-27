// GENERATED from contracts/openapi/accounting.yaml by scripts/contract-servers.mjs.
// Do not edit: change the contract and run `pnpm contracts:servers`.
package bg.taxfiller.contracts.accounting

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
//   GET /v1/vat/periods/{id}/snapshots/{revision}/files/{name} (getVatSnapshotFile): answer application/octet-stream
//   GET /actuator/health/liveness (healthLive): outside /v1 (framework or @Unversioned)
//   GET /version (version): outside /v1 (framework or @Unversioned)

/** `POST /v1/payroll/contracts/{id}/amendments` of accounting-service (`amendPayrollContract`). */
interface AmendPayrollContractEndpoint {
    @PostMapping("/payroll/contracts/{id}/amendments")
    fun amendPayrollContract(
        @PathVariable("id") id: UUID,
        @RequestBody request: PayrollAmendment,
        @RequestHeader("If-Match") ifMatch: String,
    ): ResponseEntity<PayrollContract>
}

/** `POST /v1/vat/periods/{id}/entries/bulk` of accounting-service (`bulkVatEntries`). */
interface BulkVatEntriesEndpoint {
    @PostMapping("/vat/periods/{id}/entries/bulk")
    fun bulkVatEntries(
        @PathVariable("id") id: UUID,
        @RequestBody request: VatBulkRequest,
    ): VatBulkResult
}

/** `PUT /v1/accounting-settings` of accounting-service (`changeAccountingSettings`). */
interface ChangeAccountingSettingsEndpoint {
    @PutMapping("/accounting-settings")
    fun changeAccountingSettings(
        @RequestBody request: AccountingSettingsChange,
    ): AccountingSettings
}

/** `POST /v1/payroll/runs/{id}/compute` of accounting-service (`computePayrollRun`). */
interface ComputePayrollRunEndpoint {
    @PostMapping("/payroll/runs/{id}/compute")
    fun computePayrollRun(
        @PathVariable("id") id: UUID,
        @RequestHeader("If-Match") ifMatch: String,
    ): ResponseEntity<PayrollRun>
}

/** `POST /v1/accounting-profiles` of accounting-service (`createAccountingProfile`). */
interface CreateAccountingProfileEndpoint {
    @PostMapping("/accounting-profiles")
    fun createAccountingProfile(
        @RequestBody request: AccountingProfileCreate,
        @RequestHeader("Idempotency-Key") idempotencyKey: UUID,
    ): ResponseEntity<AccountingProfile>
}

/** `POST /v1/payroll/absences` of accounting-service (`createPayrollAbsence`). */
interface CreatePayrollAbsenceEndpoint {
    @PostMapping("/payroll/absences")
    fun createPayrollAbsence(
        @RequestBody request: PayrollAbsenceCreate,
        @RequestHeader("Idempotency-Key") idempotencyKey: UUID,
    ): ResponseEntity<PayrollAbsence>
}

/** `POST /v1/payroll/civil-payments` of accounting-service (`createPayrollCivilPayment`). */
interface CreatePayrollCivilPaymentEndpoint {
    @PostMapping("/payroll/civil-payments")
    fun createPayrollCivilPayment(
        @RequestBody request: PayrollCivilPaymentCreate,
        @RequestHeader("Idempotency-Key") idempotencyKey: UUID,
    ): ResponseEntity<PayrollCivilPayment>
}

/** `POST /v1/payroll/contracts` of accounting-service (`createPayrollContract`). */
interface CreatePayrollContractEndpoint {
    @PostMapping("/payroll/contracts")
    fun createPayrollContract(
        @RequestBody request: PayrollContractCreate,
        @RequestHeader("Idempotency-Key") idempotencyKey: UUID,
    ): ResponseEntity<PayrollContract>
}

/** `POST /v1/payroll/people` of accounting-service (`createPayrollPerson`). */
interface CreatePayrollPersonEndpoint {
    @PostMapping("/payroll/people")
    fun createPayrollPerson(
        @RequestBody request: PayrollPersonCreate,
        @RequestHeader("Idempotency-Key") idempotencyKey: UUID,
    ): ResponseEntity<PayrollPerson>
}

/** `POST /v1/vat/entries` of accounting-service (`createVatEntry`). */
interface CreateVatEntryEndpoint {
    @PostMapping("/vat/entries")
    fun createVatEntry(
        @RequestBody request: VatEntryCreate,
        @RequestHeader("Idempotency-Key") idempotencyKey: UUID,
    ): ResponseEntity<VatEntry>
}

/** `DELETE /v1/payroll/absences/{id}` of accounting-service (`deletePayrollAbsence`). */
interface DeletePayrollAbsenceEndpoint {
    @DeleteMapping("/payroll/absences/{id}")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    fun deletePayrollAbsence(
        @PathVariable("id") id: UUID,
        @RequestHeader("If-Match") ifMatch: String,
    )
}

/** `DELETE /v1/payroll/civil-payments/{id}` of accounting-service (`deletePayrollCivilPayment`). */
interface DeletePayrollCivilPaymentEndpoint {
    @DeleteMapping("/payroll/civil-payments/{id}")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    fun deletePayrollCivilPayment(
        @PathVariable("id") id: UUID,
        @RequestHeader("If-Match") ifMatch: String,
    )
}

/** `DELETE /v1/payroll/contracts/{id}` of accounting-service (`deletePayrollContract`). */
interface DeletePayrollContractEndpoint {
    @DeleteMapping("/payroll/contracts/{id}")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    fun deletePayrollContract(
        @PathVariable("id") id: UUID,
        @RequestHeader("If-Match") ifMatch: String,
    )
}

/** `DELETE /v1/payroll/people/{id}` of accounting-service (`deletePayrollPerson`). */
interface DeletePayrollPersonEndpoint {
    @DeleteMapping("/payroll/people/{id}")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    fun deletePayrollPerson(
        @PathVariable("id") id: UUID,
        @RequestHeader("If-Match") ifMatch: String,
    )
}

/** `DELETE /v1/payroll/runs/{id}` of accounting-service (`deletePayrollRun`). */
interface DeletePayrollRunEndpoint {
    @DeleteMapping("/payroll/runs/{id}")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    fun deletePayrollRun(
        @PathVariable("id") id: UUID,
        @RequestHeader("If-Match") ifMatch: String,
    )
}

/** `DELETE /v1/vat/entries/{id}` of accounting-service (`deleteVatEntry`). */
interface DeleteVatEntryEndpoint {
    @DeleteMapping("/vat/entries/{id}")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    fun deleteVatEntry(
        @PathVariable("id") id: UUID,
        @RequestHeader("If-Match") ifMatch: String,
    )
}

/** `DELETE /v1/vat/periods/{id}` of accounting-service (`deleteVatPeriod`). */
interface DeleteVatPeriodEndpoint {
    @DeleteMapping("/vat/periods/{id}")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    fun deleteVatPeriod(
        @PathVariable("id") id: UUID,
        @RequestHeader("If-Match") ifMatch: String,
    )
}

/** `POST /v1/accounting-profiles/{id}/erasure` of accounting-service (`eraseAccountingProfile`). */
interface EraseAccountingProfileEndpoint {
    @PostMapping("/accounting-profiles/{id}/erasure")
    fun eraseAccountingProfile(
        @PathVariable("id") id: UUID,
        @RequestBody request: ErasureRequest,
    ): ErasureResult
}

/** `GET /v1/accounting-profiles/{id}` of accounting-service (`getAccountingProfile`). */
interface GetAccountingProfileEndpoint {
    @GetMapping("/accounting-profiles/{id}")
    fun getAccountingProfile(
        @PathVariable("id") id: UUID,
    ): ResponseEntity<AccountingProfile>
}

/** `GET /v1/accounting-profiles/{id}/on` of accounting-service (`getAccountingProfileOnDay`). */
interface GetAccountingProfileOnDayEndpoint {
    @GetMapping("/accounting-profiles/{id}/on")
    fun getAccountingProfileOnDay(
        @PathVariable("id") id: UUID,
        @RequestParam("date") @DateTimeFormat(iso = DateTimeFormat.ISO.DATE) date: LocalDate,
    ): AccountingProfileOnDay
}

/** `GET /v1/accounting-settings` of accounting-service (`getAccountingSettings`). */
interface GetAccountingSettingsEndpoint {
    @GetMapping("/accounting-settings")
    fun getAccountingSettings(): AccountingSettings
}

/** `GET /v1/payroll/absences/{id}` of accounting-service (`getPayrollAbsence`). */
interface GetPayrollAbsenceEndpoint {
    @GetMapping("/payroll/absences/{id}")
    fun getPayrollAbsence(
        @PathVariable("id") id: UUID,
    ): ResponseEntity<PayrollAbsence>
}

/** `GET /v1/payroll/civil-payments/{id}` of accounting-service (`getPayrollCivilPayment`). */
interface GetPayrollCivilPaymentEndpoint {
    @GetMapping("/payroll/civil-payments/{id}")
    fun getPayrollCivilPayment(
        @PathVariable("id") id: UUID,
    ): ResponseEntity<PayrollCivilPayment>
}

/** `GET /v1/payroll/contracts/{id}` of accounting-service (`getPayrollContract`). */
interface GetPayrollContractEndpoint {
    @GetMapping("/payroll/contracts/{id}")
    fun getPayrollContract(
        @PathVariable("id") id: UUID,
    ): ResponseEntity<PayrollContract>
}

/** `GET /v1/payroll/runs/{id}/declarations` of accounting-service (`getPayrollDeclarations`). */
interface GetPayrollDeclarationsEndpoint {
    @GetMapping("/payroll/runs/{id}/declarations")
    fun getPayrollDeclarations(
        @PathVariable("id") id: UUID,
        @RequestParam("revision", required = false) revision: Int?,
    ): PayrollDeclarationData
}

/** `GET /v1/payroll/people/{id}` of accounting-service (`getPayrollPerson`). */
interface GetPayrollPersonEndpoint {
    @GetMapping("/payroll/people/{id}")
    fun getPayrollPerson(
        @PathVariable("id") id: UUID,
    ): ResponseEntity<PayrollPerson>
}

/** `GET /v1/payroll/runs/{id}` of accounting-service (`getPayrollRun`). */
interface GetPayrollRunEndpoint {
    @GetMapping("/payroll/runs/{id}")
    fun getPayrollRun(
        @PathVariable("id") id: UUID,
    ): ResponseEntity<PayrollRun>
}

/** `GET /v1/payroll/runs/{id}/view` of accounting-service (`getPayrollRunView`). */
interface GetPayrollRunViewEndpoint {
    @GetMapping("/payroll/runs/{id}/view")
    fun getPayrollRunView(
        @PathVariable("id") id: UUID,
    ): PayrollRunView
}

/** `GET /v1/payroll/runs/{id}/payslips/{ref}` of accounting-service (`getPayslip`). */
interface GetPayslipEndpoint {
    @GetMapping("/payroll/runs/{id}/payslips/{ref}")
    fun getPayslip(
        @PathVariable("id") id: UUID,
        @PathVariable("ref") ref: UUID,
        @RequestParam("revision", required = false) revision: Int?,
    ): PayslipDetail
}

/** `GET /v1/vat/entries/{id}` of accounting-service (`getVatEntry`). */
interface GetVatEntryEndpoint {
    @GetMapping("/vat/entries/{id}")
    fun getVatEntry(
        @PathVariable("id") id: UUID,
    ): ResponseEntity<VatEntry>
}

/** `GET /v1/vat/periods/{id}/view` of accounting-service (`getVatMonthView`). */
interface GetVatMonthViewEndpoint {
    @GetMapping("/vat/periods/{id}/view")
    fun getVatMonthView(
        @PathVariable("id") id: UUID,
    ): VatMonthView
}

/** `GET /v1/vat/periods/{id}` of accounting-service (`getVatPeriod`). */
interface GetVatPeriodEndpoint {
    @GetMapping("/vat/periods/{id}")
    fun getVatPeriod(
        @PathVariable("id") id: UUID,
    ): ResponseEntity<VatPeriod>
}

/** `POST /v1/vat/periods/{id}/imports` of accounting-service (`importVatFiles`). */
interface ImportVatFilesEndpoint {
    @PostMapping("/vat/periods/{id}/imports")
    @ResponseStatus(HttpStatus.CREATED)
    fun importVatFiles(
        @PathVariable("id") id: UUID,
        @RequestBody request: VatImportRequest,
    ): VatImport
}

/** `GET /v1/accounting-profiles/{id}/history` of accounting-service (`listAccountingProfileHistory`). */
interface ListAccountingProfileHistoryEndpoint {
    @GetMapping("/accounting-profiles/{id}/history")
    fun listAccountingProfileHistory(
        @PathVariable("id") id: UUID,
        @RequestParam("limit", required = false) limit: Int?,
        @RequestParam("cursor", required = false) cursor: String?,
    ): HistoryPage
}

/** `GET /v1/accounting-profiles` of accounting-service (`listAccountingProfiles`). */
interface ListAccountingProfilesEndpoint {
    @GetMapping("/accounting-profiles")
    fun listAccountingProfiles(
        @RequestParam("client", required = false) client: UUID?,
        @RequestParam("entity", required = false) entity: UUID?,
        @RequestParam("status", required = false) status: String?,
        @RequestParam("limit", required = false) limit: Int?,
        @RequestParam("cursor", required = false) cursor: String?,
    ): AccountingProfilePage
}

/** `GET /v1/payroll/absences/{id}/history` of accounting-service (`listPayrollAbsenceHistory`). */
interface ListPayrollAbsenceHistoryEndpoint {
    @GetMapping("/payroll/absences/{id}/history")
    fun listPayrollAbsenceHistory(
        @PathVariable("id") id: UUID,
        @RequestParam("limit", required = false) limit: Int?,
        @RequestParam("cursor", required = false) cursor: String?,
    ): HistoryPage
}

/** `GET /v1/payroll/absences` of accounting-service (`listPayrollAbsences`). */
interface ListPayrollAbsencesEndpoint {
    @Suppress("LongParameterList") // the contract has this many parameters
    @GetMapping("/payroll/absences")
    fun listPayrollAbsences(
        @RequestParam("client", required = false) client: UUID?,
        @RequestParam("entity", required = false) entity: UUID?,
        @RequestParam("person", required = false) person: UUID?,
        @RequestParam("contract", required = false) contract: UUID?,
        @RequestParam("month", required = false) month: String?,
        @RequestParam("status", required = false) status: String?,
        @RequestParam("limit", required = false) limit: Int?,
        @RequestParam("cursor", required = false) cursor: String?,
    ): PayrollAbsencePage
}

/** `GET /v1/payroll/civil-payments/{id}/history` of accounting-service (`listPayrollCivilPaymentHistory`). */
interface ListPayrollCivilPaymentHistoryEndpoint {
    @GetMapping("/payroll/civil-payments/{id}/history")
    fun listPayrollCivilPaymentHistory(
        @PathVariable("id") id: UUID,
        @RequestParam("limit", required = false) limit: Int?,
        @RequestParam("cursor", required = false) cursor: String?,
    ): HistoryPage
}

/** `GET /v1/payroll/civil-payments` of accounting-service (`listPayrollCivilPayments`). */
interface ListPayrollCivilPaymentsEndpoint {
    @Suppress("LongParameterList") // the contract has this many parameters
    @GetMapping("/payroll/civil-payments")
    fun listPayrollCivilPayments(
        @RequestParam("client", required = false) client: UUID?,
        @RequestParam("entity", required = false) entity: UUID?,
        @RequestParam("person", required = false) person: UUID?,
        @RequestParam("month", required = false) month: String?,
        @RequestParam("status", required = false) status: String?,
        @RequestParam("limit", required = false) limit: Int?,
        @RequestParam("cursor", required = false) cursor: String?,
    ): PayrollCivilPaymentPage
}

/** `GET /v1/payroll/contracts/{id}/history` of accounting-service (`listPayrollContractHistory`). */
interface ListPayrollContractHistoryEndpoint {
    @GetMapping("/payroll/contracts/{id}/history")
    fun listPayrollContractHistory(
        @PathVariable("id") id: UUID,
        @RequestParam("limit", required = false) limit: Int?,
        @RequestParam("cursor", required = false) cursor: String?,
    ): HistoryPage
}

/** `GET /v1/payroll/contracts` of accounting-service (`listPayrollContracts`). */
interface ListPayrollContractsEndpoint {
    @Suppress("LongParameterList") // the contract has this many parameters
    @GetMapping("/payroll/contracts")
    fun listPayrollContracts(
        @RequestParam("client", required = false) client: UUID?,
        @RequestParam("entity", required = false) entity: UUID?,
        @RequestParam("person", required = false) person: UUID?,
        @RequestParam("month", required = false) month: String?,
        @RequestParam("status", required = false) status: String?,
        @RequestParam("limit", required = false) limit: Int?,
        @RequestParam("cursor", required = false) cursor: String?,
    ): PayrollContractPage
}

/** `GET /v1/payroll/runs/{id}/inputs` of accounting-service (`listPayrollInputs`). */
interface ListPayrollInputsEndpoint {
    @GetMapping("/payroll/runs/{id}/inputs")
    fun listPayrollInputs(
        @PathVariable("id") id: UUID,
    ): PayrollInputList
}

/** `GET /v1/payroll/people` of accounting-service (`listPayrollPeople`). */
interface ListPayrollPeopleEndpoint {
    @GetMapping("/payroll/people")
    fun listPayrollPeople(
        @RequestParam("client", required = false) client: UUID?,
        @RequestParam("entity", required = false) entity: UUID?,
        @RequestParam("status", required = false) status: String?,
        @RequestParam("limit", required = false) limit: Int?,
        @RequestParam("cursor", required = false) cursor: String?,
    ): PayrollPersonPage
}

/** `GET /v1/payroll/people/{id}/history` of accounting-service (`listPayrollPersonHistory`). */
interface ListPayrollPersonHistoryEndpoint {
    @GetMapping("/payroll/people/{id}/history")
    fun listPayrollPersonHistory(
        @PathVariable("id") id: UUID,
        @RequestParam("limit", required = false) limit: Int?,
        @RequestParam("cursor", required = false) cursor: String?,
    ): HistoryPage
}

/** `GET /v1/payroll/runs/{id}/history` of accounting-service (`listPayrollRunHistory`). */
interface ListPayrollRunHistoryEndpoint {
    @GetMapping("/payroll/runs/{id}/history")
    fun listPayrollRunHistory(
        @PathVariable("id") id: UUID,
        @RequestParam("limit", required = false) limit: Int?,
        @RequestParam("cursor", required = false) cursor: String?,
    ): HistoryPage
}

/** `GET /v1/payroll/runs` of accounting-service (`listPayrollRuns`). */
interface ListPayrollRunsEndpoint {
    @GetMapping("/payroll/runs")
    fun listPayrollRuns(
        @RequestParam("client", required = false) client: UUID?,
        @RequestParam("entity", required = false) entity: UUID?,
        @RequestParam("status", required = false) status: String?,
        @RequestParam("limit", required = false) limit: Int?,
        @RequestParam("cursor", required = false) cursor: String?,
    ): PayrollRunPage
}

/** `GET /v1/payroll/runs/{id}/snapshots` of accounting-service (`listPayrollSnapshots`). */
interface ListPayrollSnapshotsEndpoint {
    @GetMapping("/payroll/runs/{id}/snapshots")
    fun listPayrollSnapshots(
        @PathVariable("id") id: UUID,
    ): PayrollSnapshotList
}

/** `GET /v1/payroll/runs/{id}/payslips` of accounting-service (`listPayslips`). */
interface ListPayslipsEndpoint {
    @GetMapping("/payroll/runs/{id}/payslips")
    fun listPayslips(
        @PathVariable("id") id: UUID,
        @RequestParam("revision", required = false) revision: Int?,
    ): PayslipList
}

/** `GET /v1/record-kinds` of accounting-service (`listRecordKinds`). */
interface ListRecordKindsEndpoint {
    @GetMapping("/record-kinds")
    fun listRecordKinds(): RecordKindsPage
}

/** `GET /v1/vat/entries` of accounting-service (`listVatEntries`). */
interface ListVatEntriesEndpoint {
    @Suppress("LongParameterList") // the contract has this many parameters
    @GetMapping("/vat/entries")
    fun listVatEntries(
        @RequestParam("client", required = false) client: UUID?,
        @RequestParam("entity", required = false) entity: UUID?,
        @RequestParam("period", required = false) period: UUID?,
        @RequestParam("ledger", required = false) ledger: String?,
        @RequestParam("status", required = false) status: String?,
        @RequestParam("source", required = false) source: String?,
        @RequestParam("q", required = false) q: String?,
        @RequestParam("duplicates", required = false) duplicates: Boolean?,
        @RequestParam("limit", required = false) limit: Int?,
        @RequestParam("cursor", required = false) cursor: String?,
    ): VatEntryPage
}

/** `GET /v1/vat/entries/{id}/history` of accounting-service (`listVatEntryHistory`). */
interface ListVatEntryHistoryEndpoint {
    @GetMapping("/vat/entries/{id}/history")
    fun listVatEntryHistory(
        @PathVariable("id") id: UUID,
        @RequestParam("limit", required = false) limit: Int?,
        @RequestParam("cursor", required = false) cursor: String?,
    ): HistoryPage
}

/** `GET /v1/vat/periods/{id}/history` of accounting-service (`listVatPeriodHistory`). */
interface ListVatPeriodHistoryEndpoint {
    @GetMapping("/vat/periods/{id}/history")
    fun listVatPeriodHistory(
        @PathVariable("id") id: UUID,
        @RequestParam("limit", required = false) limit: Int?,
        @RequestParam("cursor", required = false) cursor: String?,
    ): HistoryPage
}

/** `GET /v1/vat/periods` of accounting-service (`listVatPeriods`). */
interface ListVatPeriodsEndpoint {
    @GetMapping("/vat/periods")
    fun listVatPeriods(
        @RequestParam("client", required = false) client: UUID?,
        @RequestParam("entity", required = false) entity: UUID?,
        @RequestParam("status", required = false) status: String?,
        @RequestParam("limit", required = false) limit: Int?,
        @RequestParam("cursor", required = false) cursor: String?,
    ): VatPeriodPage
}

/** `GET /v1/vat/periods/{id}/snapshots` of accounting-service (`listVatSnapshots`). */
interface ListVatSnapshotsEndpoint {
    @GetMapping("/vat/periods/{id}/snapshots")
    fun listVatSnapshots(
        @PathVariable("id") id: UUID,
    ): VatSnapshotList
}

/** `POST /v1/payroll/runs` of accounting-service (`openPayrollRun`). */
interface OpenPayrollRunEndpoint {
    @PostMapping("/payroll/runs")
    fun openPayrollRun(
        @RequestBody request: PayrollRunCreate,
        @RequestHeader("Idempotency-Key") idempotencyKey: UUID,
    ): ResponseEntity<PayrollRun>
}

/** `POST /v1/vat/periods` of accounting-service (`openVatPeriod`). */
interface OpenVatPeriodEndpoint {
    @PostMapping("/vat/periods")
    fun openVatPeriod(
        @RequestBody request: VatPeriodCreate,
        @RequestHeader("Idempotency-Key") idempotencyKey: UUID,
    ): ResponseEntity<VatPeriod>
}

/** `POST /v1/vat/periods/{id}/postings` of accounting-service (`postVatDocument`). */
interface PostVatDocumentEndpoint {
    @PostMapping("/vat/periods/{id}/postings")
    fun postVatDocument(
        @PathVariable("id") id: UUID,
        @RequestBody request: VatPostingRequest,
        @RequestHeader("Idempotency-Key", required = false) idempotencyKey: UUID?,
    ): VatPostedDocument
}

/** `PUT /v1/payroll/runs/{id}/inputs/{contractId}` of accounting-service (`putPayrollInput`). */
interface PutPayrollInputEndpoint {
    @PutMapping("/payroll/runs/{id}/inputs/{contractId}")
    fun putPayrollInput(
        @PathVariable("id") id: UUID,
        @PathVariable("contractId") contractId: UUID,
        @RequestBody request: PayrollInputValues,
        @RequestHeader("If-Match") ifMatch: String,
    ): ResponseEntity<PayrollRun>
}

/** `POST /v1/accounting-profiles/{id}/transitions` of accounting-service (`transitionAccountingProfile`). */
interface TransitionAccountingProfileEndpoint {
    @PostMapping("/accounting-profiles/{id}/transitions")
    fun transitionAccountingProfile(
        @PathVariable("id") id: UUID,
        @RequestBody request: TransitionRequest,
        @RequestHeader("If-Match") ifMatch: String,
    ): ResponseEntity<AccountingProfile>
}

/** `POST /v1/payroll/people/{id}/transitions` of accounting-service (`transitionPayrollPerson`). */
interface TransitionPayrollPersonEndpoint {
    @PostMapping("/payroll/people/{id}/transitions")
    fun transitionPayrollPerson(
        @PathVariable("id") id: UUID,
        @RequestBody request: TransitionRequest,
        @RequestHeader("If-Match") ifMatch: String,
    ): ResponseEntity<PayrollPerson>
}

/** `POST /v1/payroll/runs/{id}/transitions` of accounting-service (`transitionPayrollRun`). */
interface TransitionPayrollRunEndpoint {
    @PostMapping("/payroll/runs/{id}/transitions")
    fun transitionPayrollRun(
        @PathVariable("id") id: UUID,
        @RequestBody request: TransitionRequest,
        @RequestHeader("If-Match") ifMatch: String,
    ): ResponseEntity<PayrollRun>
}

/** `POST /v1/vat/entries/{id}/transitions` of accounting-service (`transitionVatEntry`). */
interface TransitionVatEntryEndpoint {
    @PostMapping("/vat/entries/{id}/transitions")
    fun transitionVatEntry(
        @PathVariable("id") id: UUID,
        @RequestBody request: TransitionRequest,
        @RequestHeader("If-Match") ifMatch: String,
    ): ResponseEntity<VatEntry>
}

/** `POST /v1/vat/periods/{id}/transitions` of accounting-service (`transitionVatPeriod`). */
interface TransitionVatPeriodEndpoint {
    @PostMapping("/vat/periods/{id}/transitions")
    fun transitionVatPeriod(
        @PathVariable("id") id: UUID,
        @RequestBody request: TransitionRequest,
        @RequestHeader("If-Match") ifMatch: String,
    ): ResponseEntity<VatPeriod>
}

/** `PATCH /v1/accounting-profiles/{id}` of accounting-service (`updateAccountingProfile`). */
interface UpdateAccountingProfileEndpoint {
    @PatchMapping("/accounting-profiles/{id}")
    fun updateAccountingProfile(
        @PathVariable("id") id: UUID,
        @RequestBody request: AccountingProfilePatch,
        @RequestHeader("If-Match") ifMatch: String,
    ): ResponseEntity<AccountingProfile>
}

/** `PATCH /v1/payroll/absences/{id}` of accounting-service (`updatePayrollAbsence`). */
interface UpdatePayrollAbsenceEndpoint {
    @PatchMapping("/payroll/absences/{id}")
    fun updatePayrollAbsence(
        @PathVariable("id") id: UUID,
        @RequestBody request: PayrollAbsencePatch,
        @RequestHeader("If-Match") ifMatch: String,
    ): ResponseEntity<PayrollAbsence>
}

/** `PATCH /v1/payroll/civil-payments/{id}` of accounting-service (`updatePayrollCivilPayment`). */
interface UpdatePayrollCivilPaymentEndpoint {
    @PatchMapping("/payroll/civil-payments/{id}")
    fun updatePayrollCivilPayment(
        @PathVariable("id") id: UUID,
        @RequestBody request: PayrollCivilPaymentPatch,
        @RequestHeader("If-Match") ifMatch: String,
    ): ResponseEntity<PayrollCivilPayment>
}

/** `PATCH /v1/payroll/contracts/{id}` of accounting-service (`updatePayrollContract`). */
interface UpdatePayrollContractEndpoint {
    @PatchMapping("/payroll/contracts/{id}")
    fun updatePayrollContract(
        @PathVariable("id") id: UUID,
        @RequestBody request: PayrollContractPatch,
        @RequestHeader("If-Match") ifMatch: String,
    ): ResponseEntity<PayrollContract>
}

/** `PATCH /v1/payroll/people/{id}` of accounting-service (`updatePayrollPerson`). */
interface UpdatePayrollPersonEndpoint {
    @PatchMapping("/payroll/people/{id}")
    fun updatePayrollPerson(
        @PathVariable("id") id: UUID,
        @RequestBody request: PayrollPersonPatch,
        @RequestHeader("If-Match") ifMatch: String,
    ): ResponseEntity<PayrollPerson>
}

/** `PATCH /v1/payroll/runs/{id}` of accounting-service (`updatePayrollRun`). */
interface UpdatePayrollRunEndpoint {
    @PatchMapping("/payroll/runs/{id}")
    fun updatePayrollRun(
        @PathVariable("id") id: UUID,
        @RequestBody request: PayrollRunPatch,
        @RequestHeader("If-Match") ifMatch: String,
    ): ResponseEntity<PayrollRun>
}

/** `PATCH /v1/vat/entries/{id}` of accounting-service (`updateVatEntry`). */
interface UpdateVatEntryEndpoint {
    @PatchMapping("/vat/entries/{id}")
    fun updateVatEntry(
        @PathVariable("id") id: UUID,
        @RequestBody request: VatEntryPatch,
        @RequestHeader("If-Match") ifMatch: String,
    ): ResponseEntity<VatEntry>
}

/** `PATCH /v1/vat/periods/{id}` of accounting-service (`updateVatPeriod`). */
interface UpdateVatPeriodEndpoint {
    @PatchMapping("/vat/periods/{id}")
    fun updateVatPeriod(
        @PathVariable("id") id: UUID,
        @RequestBody request: VatPeriodPatch,
        @RequestHeader("If-Match") ifMatch: String,
    ): ResponseEntity<VatPeriod>
}
