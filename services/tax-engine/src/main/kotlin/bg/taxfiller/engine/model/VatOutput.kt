package bg.taxfiller.engine.model

import bg.taxfiller.jurisdiction.LocalText
import com.fasterxml.jackson.databind.annotation.JsonSerialize
import java.math.BigDecimal

/** What a broken rule means: the file would be refused (or is wrong), or a person should look. */
enum class VatSeverity { BLOCKS_FILING, WARNING }

/**
 * One broken rule of the month (TX10). [code] is stable, [text] the pack's. Says where, never what: no name, identifier
 * or amount, so a finding may be stored and shown anywhere.
 */
data class VatFinding(
    val code: String,
    val severity: VatSeverity,
    val ledger: VatLedgerName?,
    val row: Int?,
    val rowRef: String?,
    val column: String?,
    val cell: String?,
    val file: String?,
    val text: LocalText,
    val legalRef: String?,
)

/** One term of a cell's sum: a ledger column, or another cell with its [sign] and, for a product, [factorCell]. */
data class VatCellPart(
    val ledger: VatLedgerName?,
    val column: String?,
    val cell: String?,
    val sign: Int,
    val factorCell: String?,
    @get:JsonSerialize(using = MoneySerializer::class) val amount: BigDecimal,
)

/** One cell of the return with its amount and where it comes from. */
data class VatCell(
    val cell: String,
    val field: String,
    val name: LocalText,
    @get:JsonSerialize(using = MoneySerializer::class) val amount: BigDecimal,
    val entered: Boolean,
    val explanation: LocalText,
    val parts: List<VatCellPart>,
    val verify: Boolean,
)

/** Sums of a ledger: over all rows, and over the rows that count in the return. [rows] is the record count of its file. */
data class VatLedgerTotals(
    val rows: Int,
    @get:JsonSerialize(contentUsing = MoneySerializer::class) val columns: Map<String, BigDecimal>,
    @get:JsonSerialize(contentUsing = MoneySerializer::class) val returnColumns: Map<String, BigDecimal>,
)

/** The VIES declaration of the month; [derived]: its lines come from the sales ledger. */
data class VatVies(
    val required: Boolean,
    val derived: Boolean,
    val rows: List<VatViesRow>,
    val callOff: List<VatCallOffRow>,
    @get:JsonSerialize(using = MoneySerializer::class) val goods: BigDecimal,
    @get:JsonSerialize(using = MoneySerializer::class) val triangular: BigDecimal,
    @get:JsonSerialize(using = MoneySerializer::class) val services: BigDecimal,
    @get:JsonSerialize(using = MoneySerializer::class) val total: BigDecimal,
)

enum class VatOutcome { TO_PAY, TO_REFUND, CARRIED_OVER, NOTHING_DUE }

/** The result of the month in money: what is paid, asked back and left open for the next months, by month of origin in [openCredits]. */
data class VatResult(
    val outcome: VatOutcome,
    @get:JsonSerialize(using = MoneySerializer::class) val toPay: BigDecimal,
    @get:JsonSerialize(using = MoneySerializer::class) val toRecover: BigDecimal,
    @get:JsonSerialize(using = MoneySerializer::class) val coveredByCredit: BigDecimal,
    @get:JsonSerialize(using = MoneySerializer::class) val payable: BigDecimal,
    @get:JsonSerialize(using = MoneySerializer::class) val refundRequested: BigDecimal,
    @get:JsonSerialize(using = MoneySerializer::class) val carriedBefore: BigDecimal,
    @get:JsonSerialize(using = MoneySerializer::class) val carriedAfter: BigDecimal,
    val openCredits: List<VatOpenCredit>,
)

/** A sentence for a person with a stable [key]: an unconfirmed rule, a check that was not made, a reason to decide. */
data class PackNote(
    val key: String,
    val text: LocalText,
)

/** A month as computed: rows with their totals filled in, cells, VIES, result and findings. */
data class VatComputed(
    val sales: List<VatLedgerRow>,
    val purchases: List<VatLedgerRow>,
    val cells: List<VatCell>,
    val salesTotals: VatLedgerTotals,
    val purchaseTotals: VatLedgerTotals,
    val vies: VatVies,
    val result: VatResult,
    val findings: List<VatFinding>,
) {
    val blocked: Boolean get() = findings.any { it.severity == VatSeverity.BLOCKS_FILING }

    /** The amount of [cell], 0.00 for a cell the form does not have. */
    fun cell(cell: String): BigDecimal = cells.firstOrNull { it.cell == cell }?.amount ?: BigDecimal.ZERO
}

/** What the files of a month hold, in the shape a computation takes. */
data class VatRead(
    val period: String?,
    val vatNumber: String?,
    val registrantName: String?,
    val declarantName: String?,
    val sales: List<VatLedgerRow>,
    val purchases: List<VatLedgerRow>,
    val vies: List<VatViesRow>,
    val callOff: List<VatCallOffRow>,
    val declaredCells: Map<String, BigDecimal>,
    val findings: List<VatFinding>,
) {
    override fun toString(): String = "VatRead(period=$period)"
}
