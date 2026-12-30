package bg.taxfiller.accounting.dto.vat

import bg.taxfiller.accounting.model.MissingItem
import bg.taxfiller.accounting.model.month.Filing
import bg.taxfiller.accounting.model.month.Step
import bg.taxfiller.accounting.model.vat.ComputedReturn
import bg.taxfiller.accounting.model.vat.SnapshotFile
import bg.taxfiller.accounting.model.vat.SourceFile
import bg.taxfiller.records.RecordEnvelope
import com.fasterxml.jackson.annotation.JsonProperty
import jakarta.validation.constraints.NotEmpty
import jakarta.validation.constraints.NotNull
import jakarta.validation.constraints.Size
import java.math.BigDecimal
import java.time.Instant
import java.time.YearMonth
import java.util.UUID

/** `VatPeriodData`: one VAT month of an entity. */
data class VatPeriodData(
    val entityId: UUID,
    val clientId: UUID,
    val period: String,
    val enteredCells: Map<String, BigDecimal>,
    val carriedCredit: BigDecimal?,
    val carriedCreditMonth: YearMonth?,
    val checked: Step?,
    val approved: Step?,
    val closed: Step?,
    val filed: Filing?,
    val reopenReason: String?,
    val closes: Int,
    val filedBefore: Boolean,
)

/** `VatPeriodCreate`. */
data class VatPeriodCreate(
    @field:NotNull val entityId: UUID? = null,
    @field:NotNull val period: YearMonth? = null,
)

/** `VatLedgerSummary`: one ledger of the month. */
data class VatLedgerSummary(
    val counts: Map<String, Int>,
    val duplicates: Int,
    val totals: Map<String, BigDecimal>,
)

/** `VatMonthView`: everything the month screen shows. */
data class VatMonthView(
    val period: RecordEnvelope<VatPeriodData>,
    val sales: VatLedgerSummary,
    val purchases: VatLedgerSummary,
    val missing: List<MissingItem>,
    @get:JsonProperty("return") val computed: ComputedReturn?,
    val engineProblem: String?,
    val snapshotRevision: Int?,
)

/** `VatSnapshot`: what the month was closed with. */
data class VatSnapshot(
    val revision: Int,
    val packVersion: String,
    val packChecksum: String,
    val currency: String,
    val checksum: String,
    val closedAt: Instant,
    val closedBy: String,
    val files: List<SnapshotFile>,
    @get:JsonProperty("return") val computed: ComputedReturn,
)

/** `VatSnapshotList`, newest first. */
data class VatSnapshotList(
    val items: List<VatSnapshot>,
)

/** `VatImportRequest`: the files of one month, base64. */
data class VatImportRequest(
    @field:NotEmpty @field:Size(max = 4) val files: List<SourceFile>? = null,
)
