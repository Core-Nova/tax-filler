package bg.taxfiller.accounting.dto.books

import bg.taxfiller.accounting.model.EngineNote
import bg.taxfiller.accounting.model.books.LedgerRow
import bg.taxfiller.accounting.model.books.PlanYear
import bg.taxfiller.accounting.model.books.Sides
import bg.taxfiller.accounting.model.books.TagAmount
import bg.taxfiller.accounting.model.books.TrialBalanceRow
import bg.taxfiller.accounting.model.month.Filing
import bg.taxfiller.accounting.model.month.Step
import bg.taxfiller.records.RecordEnvelope
import jakarta.validation.constraints.NotBlank
import jakarta.validation.constraints.NotNull
import java.math.BigDecimal
import java.time.Instant
import java.time.LocalDate
import java.util.UUID

/** `BookMonthCreate`. */
data class BookMonthCreate(
    @field:NotNull val entityId: UUID? = null,
    @field:NotBlank val period: String? = null,
)

/** `BookYearCreate`. */
data class BookYearCreate(
    @field:NotNull val entityId: UUID? = null,
    @field:NotNull val year: Int? = null,
)

/** `BookYearPatch`: the points of the checklist a person confirms, all of them. */
data class BookYearPatch(
    @field:NotNull val confirmed: Set<String>? = null,
)

/** `BookPeriodData`: a month (`YYYY-MM`) or a year (`YYYY`) of the books. */
data class BookPeriodData(
    val entityId: UUID,
    val clientId: UUID,
    val period: String,
    val checked: Step?,
    val approved: Step?,
    val closed: Step?,
    val filed: Filing?,
    val reopenReason: String?,
    val closes: Int,
    val confirmed: List<String>,
)

/** `ChecklistItemData`: a point of the checklist; a [blocking] one stops the check. */
data class ChecklistItemData(
    val point: EngineNote,
    val count: Int,
    val blocking: Boolean,
)

/** `TrialBalanceData`. */
data class TrialBalanceData(
    val from: String,
    val to: String,
    val currency: String,
    val rows: List<TrialBalanceRow>,
    val opening: Sides,
    val turnover: Sides,
    val closing: Sides,
    val balanced: Boolean,
)

/** `BookPeriodView`: the checklist and trial balance; [snapshotRevision] null: as the books are now. */
data class BookPeriodViewData(
    val period: RecordEnvelope<BookPeriodData>,
    val checklist: List<ChecklistItemData>,
    val balance: TrialBalanceData,
    val snapshotRevision: Int?,
)

/** `BookSnapshotData`: what a period was closed with. */
data class BookSnapshotData(
    val revision: Int,
    val checksum: String,
    val closedAt: Instant,
    val closedBy: String,
    val balance: TrialBalanceData,
)

/** `BookSnapshotList`, newest first. */
data class BookSnapshotList(
    val items: List<BookSnapshotData>,
)

/** The months and page of the general ledger. */
data class LedgerParams(
    val from: String? = null,
    val to: String? = null,
    val limit: Int? = null,
    val cursor: String? = null,
)

/** `AccountLedgerData`: a page of the general ledger of one account. */
data class AccountLedgerData(
    val accountId: UUID,
    val code: String,
    val name: String,
    val from: String,
    val to: String,
    val currency: String,
    val opening: Sides,
    val turnover: Sides,
    val closing: Sides,
    val items: List<LedgerRow>,
    val nextCursor: String?,
)

/** `PartnerItemsData`: what a partner owes (over zero) or is owed, by age. */
data class PartnerItemsData(
    val partnerId: String?,
    val partnerName: String?,
    val total: BigDecimal,
    val bands: Map<String, BigDecimal>,
    val items: List<OpenItemData>,
)

/** `OpenItemsData`: the open items of a company on a day. */
data class OpenItemsData(
    val asOf: LocalDate,
    val currency: String,
    val receivable: BigDecimal,
    val payable: BigDecimal,
    val partners: List<PartnerItemsData>,
)

/** `YearDepreciationData`: depreciation of the year in the books and by the tax plans. */
data class YearDepreciationData(
    val accounting: BigDecimal,
    val tax: BigDecimal,
    val notChecked: List<EngineNote>,
)

/** `YearFiguresData`: what the yearly closing and the corporate return start from. */
data class YearFiguresData(
    val year: Int,
    val currency: String,
    val income: BigDecimal,
    val expense: BigDecimal,
    val result: BigDecimal,
    val resultCarried: Boolean,
    val assets: BigDecimal,
    val liabilities: BigDecimal,
    val equity: BigDecimal,
    val tags: List<TagAmount>,
    val depreciation: YearDepreciationData,
    val accounts: List<TrialBalanceRow>,
)

/** `AssetPlansData`: both plans of an asset by year, and what of the accounting one is in the books. */
data class AssetPlansData(
    val accounting: List<PlanYear>,
    val tax: List<PlanYear>,
    val monthly: BigDecimal,
    val booked: BigDecimal,
    val carrying: BigDecimal,
    val notChecked: List<EngineNote>,
)
