package bg.taxfiller.accounting.dto.corporate

import bg.taxfiller.accounting.model.MissingItem
import bg.taxfiller.accounting.model.corporate.Adjustment
import bg.taxfiller.accounting.model.corporate.AdvancesMade
import bg.taxfiller.accounting.model.corporate.Asset
import bg.taxfiller.accounting.model.corporate.CorporateInputs
import bg.taxfiller.accounting.model.corporate.CorporateResult
import bg.taxfiller.accounting.model.corporate.DebtInterest
import bg.taxfiller.accounting.model.corporate.Donation
import bg.taxfiller.accounting.model.corporate.ExpenseTax
import bg.taxfiller.accounting.model.corporate.OpenDifference
import bg.taxfiller.accounting.model.corporate.Statements
import bg.taxfiller.accounting.model.corporate.TaxLoss
import bg.taxfiller.accounting.model.corporate.YearComputed
import bg.taxfiller.accounting.model.month.Filing
import bg.taxfiller.accounting.model.month.Step
import bg.taxfiller.records.RecordEnvelope
import jakarta.validation.constraints.NotNull
import java.math.BigDecimal
import java.time.Instant
import java.util.UUID

/** `CorporateYearCreate`. */
data class CorporateYearCreate(
    @field:NotNull val entityId: UUID? = null,
    @field:NotNull val taxYear: Int? = null,
)

/** `CorporateYearData`: one tax year of a company. The fields before [computed] are what a person enters and may change. */
data class CorporateYearData(
    val entityId: UUID,
    val clientId: UUID,
    val taxYear: Int,
    val entityKind: String,
    val statements: Statements?,
    val adjustments: List<Adjustment>,
    val assets: List<Asset>,
    val otherDepreciation: BigDecimal,
    val donations: List<Donation>,
    val interest: DebtInterest?,
    val losses: List<TaxLoss>,
    val openDifferences: List<OpenDifference>,
    val expenseTax: ExpenseTax?,
    val advances: AdvancesMade?,
    val relief: BigDecimal,
    val computed: YearComputed?,
    val checked: Step?,
    val approved: Step?,
    val closed: Step?,
    val filed: Filing?,
    val reopenReason: String?,
    val closes: Int,
    val filedBefore: Boolean,
)

/** `CorporateYearView`: everything the year's screen shows. */
data class CorporateYearView(
    val year: RecordEnvelope<CorporateYearData>,
    val missing: List<MissingItem>,
    val result: CorporateResult?,
    val snapshotRevision: Int?,
)

/** `CorporateSnapshot`: one close of a year, without what it kept. */
data class CorporateSnapshot(
    val revision: Int,
    val packVersion: String,
    val packChecksum: String,
    val currency: String,
    val totalDue: BigDecimal,
    val checksum: String,
    val closedAt: Instant,
    val closedBy: String,
)

/** `CorporateSnapshotList`. */
data class CorporateSnapshotList(
    val items: List<CorporateSnapshot>,
)

/** `CorporateSnapshotDetail`: a close with what was entered and what it was computed to. */
data class CorporateSnapshotDetail(
    val snapshot: CorporateSnapshot,
    val inputs: CorporateInputs,
    val result: CorporateResult,
)
