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

/** `POST /v1/books/bank-movements/{id}/matches` of accounting-service (`acceptBankMatch`). */
interface AcceptBankMatchEndpoint {
    @PostMapping("/books/bank-movements/{id}/matches")
    fun acceptBankMatch(
        @PathVariable("id") id: UUID,
        @RequestBody request: BankMatchAccept,
        @RequestHeader("Idempotency-Key") idempotencyKey: UUID,
        @RequestHeader("If-Match") ifMatch: String,
    ): ResponseEntity<BankMovementView>
}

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

/** `POST /v1/corporate/years/{id}/carry` of accounting-service (`carryCorporateYear`). */
interface CarryCorporateYearEndpoint {
    @PostMapping("/corporate/years/{id}/carry")
    fun carryCorporateYear(
        @PathVariable("id") id: UUID,
        @RequestHeader("If-Match") ifMatch: String,
    ): ResponseEntity<CorporateYear>
}

/** `PUT /v1/accounting-settings` of accounting-service (`changeAccountingSettings`). */
interface ChangeAccountingSettingsEndpoint {
    @PutMapping("/accounting-settings")
    fun changeAccountingSettings(
        @RequestBody request: AccountingSettingsChange,
    ): AccountingSettings
}

/** `PUT /v1/books/posting-rules/{rule}` of accounting-service (`changePostingRule`). */
interface ChangePostingRuleEndpoint {
    @PutMapping("/books/posting-rules/{rule}")
    fun changePostingRule(
        @PathVariable("rule") rule: String,
        @RequestBody request: PostingRuleChange,
    ): PostingRule
}

/** `POST /v1/corporate/years/{id}/compute` of accounting-service (`computeCorporateYear`). */
interface ComputeCorporateYearEndpoint {
    @PostMapping("/corporate/years/{id}/compute")
    fun computeCorporateYear(
        @PathVariable("id") id: UUID,
        @RequestHeader("If-Match") ifMatch: String,
    ): ResponseEntity<CorporateYear>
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

/** `POST /v1/books/accounts` of accounting-service (`createBookAccount`). */
interface CreateBookAccountEndpoint {
    @PostMapping("/books/accounts")
    fun createBookAccount(
        @RequestBody request: BookAccountCreate,
        @RequestHeader("Idempotency-Key") idempotencyKey: UUID,
    ): ResponseEntity<BookAccount>
}

/** `POST /v1/books/assets` of accounting-service (`createFixedAsset`). */
interface CreateFixedAssetEndpoint {
    @PostMapping("/books/assets")
    fun createFixedAsset(
        @RequestBody request: FixedAssetCreate,
        @RequestHeader("Idempotency-Key") idempotencyKey: UUID,
    ): ResponseEntity<FixedAsset>
}

/** `POST /v1/books/entries` of accounting-service (`createJournalEntry`). */
interface CreateJournalEntryEndpoint {
    @PostMapping("/books/entries")
    fun createJournalEntry(
        @RequestBody request: JournalEntryCreate,
        @RequestHeader("Idempotency-Key") idempotencyKey: UUID,
    ): ResponseEntity<JournalEntry>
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

/** `DELETE /v1/books/bank-movements/{id}` of accounting-service (`deleteBankMovement`). */
interface DeleteBankMovementEndpoint {
    @DeleteMapping("/books/bank-movements/{id}")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    fun deleteBankMovement(
        @PathVariable("id") id: UUID,
        @RequestHeader("If-Match") ifMatch: String,
    )
}

/** `DELETE /v1/books/accounts/{id}` of accounting-service (`deleteBookAccount`). */
interface DeleteBookAccountEndpoint {
    @DeleteMapping("/books/accounts/{id}")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    fun deleteBookAccount(
        @PathVariable("id") id: UUID,
        @RequestHeader("If-Match") ifMatch: String,
    )
}

/** `DELETE /v1/books/months/{id}` of accounting-service (`deleteBookMonth`). */
interface DeleteBookMonthEndpoint {
    @DeleteMapping("/books/months/{id}")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    fun deleteBookMonth(
        @PathVariable("id") id: UUID,
        @RequestHeader("If-Match") ifMatch: String,
    )
}

/** `DELETE /v1/books/years/{id}` of accounting-service (`deleteBookYear`). */
interface DeleteBookYearEndpoint {
    @DeleteMapping("/books/years/{id}")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    fun deleteBookYear(
        @PathVariable("id") id: UUID,
        @RequestHeader("If-Match") ifMatch: String,
    )
}

/** `DELETE /v1/corporate/years/{id}` of accounting-service (`deleteCorporateYear`). */
interface DeleteCorporateYearEndpoint {
    @DeleteMapping("/corporate/years/{id}")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    fun deleteCorporateYear(
        @PathVariable("id") id: UUID,
        @RequestHeader("If-Match") ifMatch: String,
    )
}

/** `DELETE /v1/books/assets/{id}` of accounting-service (`deleteFixedAsset`). */
interface DeleteFixedAssetEndpoint {
    @DeleteMapping("/books/assets/{id}")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    fun deleteFixedAsset(
        @PathVariable("id") id: UUID,
        @RequestHeader("If-Match") ifMatch: String,
    )
}

/** `DELETE /v1/books/entries/{id}` of accounting-service (`deleteJournalEntry`). */
interface DeleteJournalEntryEndpoint {
    @DeleteMapping("/books/entries/{id}")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    fun deleteJournalEntry(
        @PathVariable("id") id: UUID,
        @RequestHeader("If-Match") ifMatch: String,
    )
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

/** `GET /v1/books/ledger` of accounting-service (`getAccountLedger`). */
interface GetAccountLedgerEndpoint {
    @GetMapping("/books/ledger")
    fun getAccountLedger(
        @RequestParam("accountId") accountId: UUID,
        @RequestParam("from", required = false) from: String?,
        @RequestParam("to", required = false) to: String?,
        @RequestParam("limit", required = false) limit: Int?,
        @RequestParam("cursor", required = false) cursor: String?,
    ): AccountLedger
}

/** `GET /v1/books/bank-movements/{id}` of accounting-service (`getBankMovement`). */
interface GetBankMovementEndpoint {
    @GetMapping("/books/bank-movements/{id}")
    fun getBankMovement(
        @PathVariable("id") id: UUID,
    ): ResponseEntity<BankMovementView>
}

/** `GET /v1/books/accounts/{id}` of accounting-service (`getBookAccount`). */
interface GetBookAccountEndpoint {
    @GetMapping("/books/accounts/{id}")
    fun getBookAccount(
        @PathVariable("id") id: UUID,
    ): ResponseEntity<BookAccount>
}

/** `GET /v1/books/months/{id}` of accounting-service (`getBookMonth`). */
interface GetBookMonthEndpoint {
    @GetMapping("/books/months/{id}")
    fun getBookMonth(
        @PathVariable("id") id: UUID,
    ): ResponseEntity<BookPeriod>
}

/** `GET /v1/books/months/{id}/view` of accounting-service (`getBookMonthView`). */
interface GetBookMonthViewEndpoint {
    @GetMapping("/books/months/{id}/view")
    fun getBookMonthView(
        @PathVariable("id") id: UUID,
    ): BookPeriodView
}

/** `GET /v1/books/years/{id}` of accounting-service (`getBookYear`). */
interface GetBookYearEndpoint {
    @GetMapping("/books/years/{id}")
    fun getBookYear(
        @PathVariable("id") id: UUID,
    ): ResponseEntity<BookPeriod>
}

/** `GET /v1/books/years/{id}/view` of accounting-service (`getBookYearView`). */
interface GetBookYearViewEndpoint {
    @GetMapping("/books/years/{id}/view")
    fun getBookYearView(
        @PathVariable("id") id: UUID,
    ): BookPeriodView
}

/** `GET /v1/corporate/years/{id}/snapshots/{revision}` of accounting-service (`getCorporateSnapshot`). */
interface GetCorporateSnapshotEndpoint {
    @GetMapping("/corporate/years/{id}/snapshots/{revision}")
    fun getCorporateSnapshot(
        @PathVariable("id") id: UUID,
        @PathVariable("revision") revision: Int,
    ): CorporateSnapshotDetail
}

/** `GET /v1/corporate/years/{id}` of accounting-service (`getCorporateYear`). */
interface GetCorporateYearEndpoint {
    @GetMapping("/corporate/years/{id}")
    fun getCorporateYear(
        @PathVariable("id") id: UUID,
    ): ResponseEntity<CorporateYear>
}

/** `GET /v1/corporate/years/{id}/view` of accounting-service (`getCorporateYearView`). */
interface GetCorporateYearViewEndpoint {
    @GetMapping("/corporate/years/{id}/view")
    fun getCorporateYearView(
        @PathVariable("id") id: UUID,
    ): CorporateYearView
}

/** `GET /v1/books/assets/{id}` of accounting-service (`getFixedAsset`). */
interface GetFixedAssetEndpoint {
    @GetMapping("/books/assets/{id}")
    fun getFixedAsset(
        @PathVariable("id") id: UUID,
    ): ResponseEntity<FixedAsset>
}

/** `GET /v1/books/assets/{id}/plan` of accounting-service (`getFixedAssetPlan`). */
interface GetFixedAssetPlanEndpoint {
    @GetMapping("/books/assets/{id}/plan")
    fun getFixedAssetPlan(
        @PathVariable("id") id: UUID,
    ): FixedAssetPlans
}

/** `GET /v1/books/entries/{id}` of accounting-service (`getJournalEntry`). */
interface GetJournalEntryEndpoint {
    @GetMapping("/books/entries/{id}")
    fun getJournalEntry(
        @PathVariable("id") id: UUID,
    ): ResponseEntity<JournalEntry>
}

/** `GET /v1/books/open-items` of accounting-service (`getOpenItems`). */
interface GetOpenItemsEndpoint {
    @GetMapping("/books/open-items")
    fun getOpenItems(
        @RequestParam("entityId") entityId: UUID,
        @RequestParam("asOf", required = false) @DateTimeFormat(iso = DateTimeFormat.ISO.DATE) asOf: LocalDate?,
    ): OpenItems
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

/** `GET /v1/books/trial-balance` of accounting-service (`getTrialBalance`). */
interface GetTrialBalanceEndpoint {
    @GetMapping("/books/trial-balance")
    fun getTrialBalance(
        @RequestParam("entityId") entityId: UUID,
        @RequestParam("from", required = false) from: String?,
        @RequestParam("to", required = false) to: String?,
    ): TrialBalance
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

/** `GET /v1/books/year-figures` of accounting-service (`getYearFigures`). */
interface GetYearFiguresEndpoint {
    @GetMapping("/books/year-figures")
    fun getYearFigures(
        @RequestParam("entityId") entityId: UUID,
        @RequestParam("year") year: Int,
    ): YearFigures
}

/** `POST /v1/books/bank-movements` of accounting-service (`importBankMovements`). */
interface ImportBankMovementsEndpoint {
    @PostMapping("/books/bank-movements")
    fun importBankMovements(
        @RequestBody request: BankStatementImport,
        @RequestHeader("Idempotency-Key") idempotencyKey: UUID,
    ): BankStatementImported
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

/** `GET /v1/books/bank-movements/{id}/history` of accounting-service (`listBankMovementHistory`). */
interface ListBankMovementHistoryEndpoint {
    @GetMapping("/books/bank-movements/{id}/history")
    fun listBankMovementHistory(
        @PathVariable("id") id: UUID,
        @RequestParam("limit", required = false) limit: Int?,
        @RequestParam("cursor", required = false) cursor: String?,
    ): HistoryPage
}

/** `GET /v1/books/bank-movements` of accounting-service (`listBankMovements`). */
interface ListBankMovementsEndpoint {
    @Suppress("LongParameterList") // the contract has this many parameters
    @GetMapping("/books/bank-movements")
    fun listBankMovements(
        @RequestParam("client", required = false) client: UUID?,
        @RequestParam("entity", required = false) entity: UUID?,
        @RequestParam("status", required = false) status: String?,
        @RequestParam("account", required = false) account: UUID?,
        @RequestParam("statement", required = false) statement: UUID?,
        @RequestParam("from", required = false) @DateTimeFormat(iso = DateTimeFormat.ISO.DATE) from: LocalDate?,
        @RequestParam("to", required = false) @DateTimeFormat(iso = DateTimeFormat.ISO.DATE) to: LocalDate?,
        @RequestParam("limit", required = false) limit: Int?,
        @RequestParam("cursor", required = false) cursor: String?,
    ): BankMovementPage
}

/** `GET /v1/books/accounts/{id}/history` of accounting-service (`listBookAccountHistory`). */
interface ListBookAccountHistoryEndpoint {
    @GetMapping("/books/accounts/{id}/history")
    fun listBookAccountHistory(
        @PathVariable("id") id: UUID,
        @RequestParam("limit", required = false) limit: Int?,
        @RequestParam("cursor", required = false) cursor: String?,
    ): HistoryPage
}

/** `GET /v1/books/accounts` of accounting-service (`listBookAccounts`). */
interface ListBookAccountsEndpoint {
    @Suppress("LongParameterList") // the contract has this many parameters
    @GetMapping("/books/accounts")
    fun listBookAccounts(
        @RequestParam("client", required = false) client: UUID?,
        @RequestParam("entity", required = false) entity: UUID?,
        @RequestParam("status", required = false) status: String?,
        @RequestParam("type", required = false) type: String?,
        @RequestParam("role", required = false) role: String?,
        @RequestParam("q", required = false) q: String?,
        @RequestParam("limit", required = false) limit: Int?,
        @RequestParam("cursor", required = false) cursor: String?,
    ): BookAccountPage
}

/** `GET /v1/books/months/{id}/history` of accounting-service (`listBookMonthHistory`). */
interface ListBookMonthHistoryEndpoint {
    @GetMapping("/books/months/{id}/history")
    fun listBookMonthHistory(
        @PathVariable("id") id: UUID,
        @RequestParam("limit", required = false) limit: Int?,
        @RequestParam("cursor", required = false) cursor: String?,
    ): HistoryPage
}

/** `GET /v1/books/months` of accounting-service (`listBookMonths`). */
interface ListBookMonthsEndpoint {
    @GetMapping("/books/months")
    fun listBookMonths(
        @RequestParam("client", required = false) client: UUID?,
        @RequestParam("entity", required = false) entity: UUID?,
        @RequestParam("status", required = false) status: String?,
        @RequestParam("limit", required = false) limit: Int?,
        @RequestParam("cursor", required = false) cursor: String?,
    ): BookPeriodPage
}

/** `GET /v1/books/months/{id}/snapshots` of accounting-service (`listBookMonthSnapshots`). */
interface ListBookMonthSnapshotsEndpoint {
    @GetMapping("/books/months/{id}/snapshots")
    fun listBookMonthSnapshots(
        @PathVariable("id") id: UUID,
    ): BookSnapshotList
}

/** `GET /v1/books/years/{id}/history` of accounting-service (`listBookYearHistory`). */
interface ListBookYearHistoryEndpoint {
    @GetMapping("/books/years/{id}/history")
    fun listBookYearHistory(
        @PathVariable("id") id: UUID,
        @RequestParam("limit", required = false) limit: Int?,
        @RequestParam("cursor", required = false) cursor: String?,
    ): HistoryPage
}

/** `GET /v1/books/years` of accounting-service (`listBookYears`). */
interface ListBookYearsEndpoint {
    @GetMapping("/books/years")
    fun listBookYears(
        @RequestParam("client", required = false) client: UUID?,
        @RequestParam("entity", required = false) entity: UUID?,
        @RequestParam("status", required = false) status: String?,
        @RequestParam("limit", required = false) limit: Int?,
        @RequestParam("cursor", required = false) cursor: String?,
    ): BookPeriodPage
}

/** `GET /v1/books/years/{id}/snapshots` of accounting-service (`listBookYearSnapshots`). */
interface ListBookYearSnapshotsEndpoint {
    @GetMapping("/books/years/{id}/snapshots")
    fun listBookYearSnapshots(
        @PathVariable("id") id: UUID,
    ): BookSnapshotList
}

/** `GET /v1/corporate/years/{id}/snapshots` of accounting-service (`listCorporateSnapshots`). */
interface ListCorporateSnapshotsEndpoint {
    @GetMapping("/corporate/years/{id}/snapshots")
    fun listCorporateSnapshots(
        @PathVariable("id") id: UUID,
    ): CorporateSnapshotList
}

/** `GET /v1/corporate/years/{id}/history` of accounting-service (`listCorporateYearHistory`). */
interface ListCorporateYearHistoryEndpoint {
    @GetMapping("/corporate/years/{id}/history")
    fun listCorporateYearHistory(
        @PathVariable("id") id: UUID,
        @RequestParam("limit", required = false) limit: Int?,
        @RequestParam("cursor", required = false) cursor: String?,
    ): HistoryPage
}

/** `GET /v1/corporate/years` of accounting-service (`listCorporateYears`). */
interface ListCorporateYearsEndpoint {
    @GetMapping("/corporate/years")
    fun listCorporateYears(
        @RequestParam("client", required = false) client: UUID?,
        @RequestParam("entity", required = false) entity: UUID?,
        @RequestParam("status", required = false) status: String?,
        @RequestParam("limit", required = false) limit: Int?,
        @RequestParam("cursor", required = false) cursor: String?,
    ): CorporateYearPage
}

/** `GET /v1/books/assets/{id}/history` of accounting-service (`listFixedAssetHistory`). */
interface ListFixedAssetHistoryEndpoint {
    @GetMapping("/books/assets/{id}/history")
    fun listFixedAssetHistory(
        @PathVariable("id") id: UUID,
        @RequestParam("limit", required = false) limit: Int?,
        @RequestParam("cursor", required = false) cursor: String?,
    ): HistoryPage
}

/** `GET /v1/books/assets` of accounting-service (`listFixedAssets`). */
interface ListFixedAssetsEndpoint {
    @GetMapping("/books/assets")
    fun listFixedAssets(
        @RequestParam("client", required = false) client: UUID?,
        @RequestParam("entity", required = false) entity: UUID?,
        @RequestParam("status", required = false) status: String?,
        @RequestParam("limit", required = false) limit: Int?,
        @RequestParam("cursor", required = false) cursor: String?,
    ): FixedAssetPage
}

/** `GET /v1/books/entries` of accounting-service (`listJournalEntries`). */
interface ListJournalEntriesEndpoint {
    @Suppress("LongParameterList") // the contract has this many parameters
    @GetMapping("/books/entries")
    fun listJournalEntries(
        @RequestParam("client", required = false) client: UUID?,
        @RequestParam("entity", required = false) entity: UUID?,
        @RequestParam("status", required = false) status: String?,
        @RequestParam("source", required = false) source: String?,
        @RequestParam("account", required = false) account: UUID?,
        @RequestParam("from", required = false) @DateTimeFormat(iso = DateTimeFormat.ISO.DATE) from: LocalDate?,
        @RequestParam("to", required = false) @DateTimeFormat(iso = DateTimeFormat.ISO.DATE) to: LocalDate?,
        @RequestParam("q", required = false) q: String?,
        @RequestParam("limit", required = false) limit: Int?,
        @RequestParam("cursor", required = false) cursor: String?,
    ): JournalEntryPage
}

/** `GET /v1/books/entries/{id}/history` of accounting-service (`listJournalEntryHistory`). */
interface ListJournalEntryHistoryEndpoint {
    @GetMapping("/books/entries/{id}/history")
    fun listJournalEntryHistory(
        @PathVariable("id") id: UUID,
        @RequestParam("limit", required = false) limit: Int?,
        @RequestParam("cursor", required = false) cursor: String?,
    ): HistoryPage
}

/** `GET /v1/books/bank-movements/{id}/suggestions` of accounting-service (`listMatchSuggestions`). */
interface ListMatchSuggestionsEndpoint {
    @GetMapping("/books/bank-movements/{id}/suggestions")
    fun listMatchSuggestions(
        @PathVariable("id") id: UUID,
    ): MatchSuggestionList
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

/** `GET /v1/books/posting-rules` of accounting-service (`listPostingRules`). */
interface ListPostingRulesEndpoint {
    @GetMapping("/books/posting-rules")
    fun listPostingRules(
        @RequestParam("entityId") entityId: UUID,
    ): PostingRuleList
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

/** `POST /v1/books/months` of accounting-service (`openBookMonth`). */
interface OpenBookMonthEndpoint {
    @PostMapping("/books/months")
    fun openBookMonth(
        @RequestBody request: BookMonthCreate,
        @RequestHeader("Idempotency-Key") idempotencyKey: UUID,
    ): ResponseEntity<BookPeriod>
}

/** `POST /v1/books/years` of accounting-service (`openBookYear`). */
interface OpenBookYearEndpoint {
    @PostMapping("/books/years")
    fun openBookYear(
        @RequestBody request: BookYearCreate,
        @RequestHeader("Idempotency-Key") idempotencyKey: UUID,
    ): ResponseEntity<BookPeriod>
}

/** `POST /v1/corporate/years` of accounting-service (`openCorporateYear`). */
interface OpenCorporateYearEndpoint {
    @PostMapping("/corporate/years")
    fun openCorporateYear(
        @RequestBody request: CorporateYearCreate,
        @RequestHeader("Idempotency-Key") idempotencyKey: UUID,
    ): ResponseEntity<CorporateYear>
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

/** `POST /v1/books/proposals` of accounting-service (`proposeJournalEntries`). */
interface ProposeJournalEntriesEndpoint {
    @PostMapping("/books/proposals")
    fun proposeJournalEntries(
        @RequestBody request: BookProposalRequest,
        @RequestHeader("Idempotency-Key") idempotencyKey: UUID,
    ): BookProposalResult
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

/** `POST /v1/books/entries/{id}/reversal` of accounting-service (`reverseJournalEntry`). */
interface ReverseJournalEntryEndpoint {
    @PostMapping("/books/entries/{id}/reversal")
    fun reverseJournalEntry(
        @PathVariable("id") id: UUID,
        @RequestBody request: JournalEntryReversal,
        @RequestHeader("If-Match") ifMatch: String,
    ): ResponseEntity<JournalEntry>
}

/** `POST /v1/books/accounts/start` of accounting-service (`startBookAccounts`). */
interface StartBookAccountsEndpoint {
    @PostMapping("/books/accounts/start")
    fun startBookAccounts(
        @RequestBody request: BookChartStart,
    ): BookChartStarted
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

/** `POST /v1/books/bank-movements/{id}/transitions` of accounting-service (`transitionBankMovement`). */
interface TransitionBankMovementEndpoint {
    @PostMapping("/books/bank-movements/{id}/transitions")
    fun transitionBankMovement(
        @PathVariable("id") id: UUID,
        @RequestBody request: TransitionRequest,
        @RequestHeader("If-Match") ifMatch: String,
    ): ResponseEntity<BankMovementView>
}

/** `POST /v1/books/accounts/{id}/transitions` of accounting-service (`transitionBookAccount`). */
interface TransitionBookAccountEndpoint {
    @PostMapping("/books/accounts/{id}/transitions")
    fun transitionBookAccount(
        @PathVariable("id") id: UUID,
        @RequestBody request: TransitionRequest,
        @RequestHeader("If-Match") ifMatch: String,
    ): ResponseEntity<BookAccount>
}

/** `POST /v1/books/months/{id}/transitions` of accounting-service (`transitionBookMonth`). */
interface TransitionBookMonthEndpoint {
    @PostMapping("/books/months/{id}/transitions")
    fun transitionBookMonth(
        @PathVariable("id") id: UUID,
        @RequestBody request: TransitionRequest,
        @RequestHeader("If-Match") ifMatch: String,
    ): ResponseEntity<BookPeriod>
}

/** `POST /v1/books/years/{id}/transitions` of accounting-service (`transitionBookYear`). */
interface TransitionBookYearEndpoint {
    @PostMapping("/books/years/{id}/transitions")
    fun transitionBookYear(
        @PathVariable("id") id: UUID,
        @RequestBody request: TransitionRequest,
        @RequestHeader("If-Match") ifMatch: String,
    ): ResponseEntity<BookPeriod>
}

/** `POST /v1/corporate/years/{id}/transitions` of accounting-service (`transitionCorporateYear`). */
interface TransitionCorporateYearEndpoint {
    @PostMapping("/corporate/years/{id}/transitions")
    fun transitionCorporateYear(
        @PathVariable("id") id: UUID,
        @RequestBody request: TransitionRequest,
        @RequestHeader("If-Match") ifMatch: String,
    ): ResponseEntity<CorporateYear>
}

/** `POST /v1/books/assets/{id}/transitions` of accounting-service (`transitionFixedAsset`). */
interface TransitionFixedAssetEndpoint {
    @PostMapping("/books/assets/{id}/transitions")
    fun transitionFixedAsset(
        @PathVariable("id") id: UUID,
        @RequestBody request: TransitionRequest,
        @RequestHeader("If-Match") ifMatch: String,
    ): ResponseEntity<FixedAsset>
}

/** `POST /v1/books/entries/{id}/transitions` of accounting-service (`transitionJournalEntry`). */
interface TransitionJournalEntryEndpoint {
    @PostMapping("/books/entries/{id}/transitions")
    fun transitionJournalEntry(
        @PathVariable("id") id: UUID,
        @RequestBody request: TransitionRequest,
        @RequestHeader("If-Match") ifMatch: String,
    ): ResponseEntity<JournalEntry>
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

/** `POST /v1/books/bank-movements/{id}/undo` of accounting-service (`undoBankMatch`). */
interface UndoBankMatchEndpoint {
    @PostMapping("/books/bank-movements/{id}/undo")
    fun undoBankMatch(
        @PathVariable("id") id: UUID,
        @RequestBody request: BankMatchUndo,
        @RequestHeader("If-Match") ifMatch: String,
    ): ResponseEntity<BankMovementView>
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

/** `PATCH /v1/books/accounts/{id}` of accounting-service (`updateBookAccount`). */
interface UpdateBookAccountEndpoint {
    @PatchMapping("/books/accounts/{id}")
    fun updateBookAccount(
        @PathVariable("id") id: UUID,
        @RequestBody request: BookAccountPatch,
        @RequestHeader("If-Match") ifMatch: String,
    ): ResponseEntity<BookAccount>
}

/** `PATCH /v1/books/years/{id}` of accounting-service (`updateBookYear`). */
interface UpdateBookYearEndpoint {
    @PatchMapping("/books/years/{id}")
    fun updateBookYear(
        @PathVariable("id") id: UUID,
        @RequestBody request: BookYearPatch,
        @RequestHeader("If-Match") ifMatch: String,
    ): ResponseEntity<BookPeriod>
}

/** `PATCH /v1/corporate/years/{id}` of accounting-service (`updateCorporateYear`). */
interface UpdateCorporateYearEndpoint {
    @PatchMapping("/corporate/years/{id}")
    fun updateCorporateYear(
        @PathVariable("id") id: UUID,
        @RequestBody request: CorporateYearPatch,
        @RequestHeader("If-Match") ifMatch: String,
    ): ResponseEntity<CorporateYear>
}

/** `PATCH /v1/books/assets/{id}` of accounting-service (`updateFixedAsset`). */
interface UpdateFixedAssetEndpoint {
    @PatchMapping("/books/assets/{id}")
    fun updateFixedAsset(
        @PathVariable("id") id: UUID,
        @RequestBody request: FixedAssetPatch,
        @RequestHeader("If-Match") ifMatch: String,
    ): ResponseEntity<FixedAsset>
}

/** `PATCH /v1/books/entries/{id}` of accounting-service (`updateJournalEntry`). */
interface UpdateJournalEntryEndpoint {
    @PatchMapping("/books/entries/{id}")
    fun updateJournalEntry(
        @PathVariable("id") id: UUID,
        @RequestBody request: JournalEntryPatch,
        @RequestHeader("If-Match") ifMatch: String,
    ): ResponseEntity<JournalEntry>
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
