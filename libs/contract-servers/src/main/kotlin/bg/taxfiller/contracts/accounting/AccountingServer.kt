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

/** `POST /v1/accounting-profiles` of accounting-service (`createAccountingProfile`). */
interface CreateAccountingProfileEndpoint {
    @PostMapping("/accounting-profiles")
    fun createAccountingProfile(
        @RequestBody request: AccountingProfileCreate,
        @RequestHeader("Idempotency-Key") idempotencyKey: UUID,
    ): ResponseEntity<AccountingProfile>
}

/** `POST /v1/vat/entries` of accounting-service (`createVatEntry`). */
interface CreateVatEntryEndpoint {
    @PostMapping("/vat/entries")
    fun createVatEntry(
        @RequestBody request: VatEntryCreate,
        @RequestHeader("Idempotency-Key") idempotencyKey: UUID,
    ): ResponseEntity<VatEntry>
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

/** `POST /v1/accounting-profiles/{id}/transitions` of accounting-service (`transitionAccountingProfile`). */
interface TransitionAccountingProfileEndpoint {
    @PostMapping("/accounting-profiles/{id}/transitions")
    fun transitionAccountingProfile(
        @PathVariable("id") id: UUID,
        @RequestBody request: TransitionRequest,
        @RequestHeader("If-Match") ifMatch: String,
    ): ResponseEntity<AccountingProfile>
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
