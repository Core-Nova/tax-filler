package bg.taxfiller.accounting.model.vat

import bg.taxfiller.accounting.model.RecordView
import java.math.BigDecimal
import java.time.Instant
import java.util.UUID

/** Something the month still needs: a stable [code], how many of it, and whether the month cannot be checked without it. */
data class MissingItem(
    val code: String,
    val count: Int = 1,
    val blocking: Boolean = true,
)

object MissingCodes {
    const val DRAFT_ENTRIES = "draft_entries"
    const val DUPLICATE_ENTRIES = "duplicate_entries"
    const val PREVIOUS_MONTH_OPEN = "previous_month_open"
    const val REPRESENTATIVE = "representative"
    const val NO_ENTRIES = "no_entries"
}

/** The numbers of one ledger: entries by status, those with a twin, and the sums of the ready ones by column. */
data class LedgerSummary(
    val counts: Map<String, Int>,
    val duplicates: Int,
    val totals: Map<String, BigDecimal>,
)

/** One close of the month: what was computed and the files made. */
data class Snapshot(
    val id: UUID,
    val periodId: UUID,
    val revision: Int,
    val packVersion: String,
    val packChecksum: String,
    val currency: String,
    val result: ComputedReturn,
    val checksum: String,
    val closedAt: Instant,
    val closedBy: String,
    val files: List<SnapshotFile>,
)

/** A file of a snapshot without its bytes. */
data class SnapshotFile(
    val name: String,
    val records: Int,
    val sha256: String,
)

/** Everything the month screen shows. [computed] is null when tax-engine could not answer ([engineProblem] says why). */
data class MonthView(
    val period: RecordView<VatPeriod>,
    val ledgers: Map<Ledger, LedgerSummary>,
    val missing: List<MissingItem>,
    val computed: ComputedReturn?,
    val engineProblem: String?,
    val snapshotRevision: Int?,
)

/** The outcome of a bulk action for one entry: null [problem] when it was done. */
data class BulkResult(
    val id: UUID,
    val status: String?,
    val problem: String?,
)

/** An import of another program's files. */
data class VatImport(
    val id: UUID,
    val periodId: UUID,
    val checksum: String,
    val files: List<String>,
    val entries: Int,
    val duplicates: Int,
    val declaredCells: Map<String, BigDecimal>,
    val findings: List<Finding>,
    val createdAt: Instant,
)

/** A document put into the ledgers: what tax-engine proposed and the drafts made from it. */
data class PostedDocument(
    val proposal: PostingProposal,
    val entries: List<RecordView<VatEntry>>,
)
