package bg.taxfiller.engine.rules.vat

import bg.taxfiller.engine.model.VatCell
import bg.taxfiller.engine.model.VatFinding
import bg.taxfiller.engine.model.VatLedgerName
import bg.taxfiller.engine.model.VatLedgerRow
import bg.taxfiller.engine.model.VatLedgerTotals
import bg.taxfiller.engine.model.VatResult
import bg.taxfiller.engine.model.VatVies
import java.math.BigDecimal

/** A computed month, as the checks see it. */
class VatChecked(
    val month: VatMonth,
    val cells: List<VatCell>,
    val totals: Map<VatLedgerName, VatLedgerTotals>,
    val vies: VatVies,
    val result: VatResult,
) {
    val pack: VatPack = month.pack
    private val amounts = cells.associate { it.cell to it.amount }

    /** The credit of earlier months and how long it may be deducted. */
    val credits: VatCredits = VatCredits(month)

    /** The records of every file this month needs. */
    val records: List<VatFileRecords> by lazy { VatRecords.of(this) }

    fun cell(code: String): BigDecimal = amounts[code] ?: ZERO

    fun cellOf(role: VatCellRole): BigDecimal = cell(pack.cellOf(role).cell)
}

/** One group of rules of the monthly check; a new group is a new class in [VatCalculator]'s list. */
fun interface VatCheck {
    fun check(checked: VatChecked): List<VatFinding>
}

/** A check that looks at one row at a time. */
abstract class VatRowCheck : VatCheck {
    final override fun check(checked: VatChecked): List<VatFinding> =
        checked.month.allRows().flatMap { (ledger, row) -> check(VatRowPlace(checked.month, ledger, row)) }

    abstract fun check(at: VatRowPlace): List<VatFinding>
}

/** A row in its ledger with the pack around it. */
class VatRowPlace(
    val month: VatMonth,
    val ledger: VatLedgerName,
    val row: VatLedgerRow,
) {
    val pack: VatPack = month.pack
    val def: VatLedgerDef = pack.ledger(ledger)
    val type: VatDocumentTypeDef? = pack.documentType(row.documentType)

    /** The finding of [code] here when [broken]. */
    fun finding(
        code: String,
        broken: Boolean,
        column: String? = null,
    ): VatFinding? = if (broken) pack.finding(code, VatPlace(ledger = ledger, row = row, column = column)) else null

    /** Whether the row cancels a document: amounts against the sign its type has (a negative invoice). */
    fun cancels(): Boolean {
        val expected = type?.sign ?: 1
        return row.amounts.values.any { it.signum() == -expected }
    }

    fun purchaseCredit(): List<String> = if (ledger == VatLedgerName.PURCHASES) pack.creditColumns() else emptyList()
}

/** The purchase columns that give a credit, full or partial. */
internal fun VatPack.creditColumns(): List<String> =
    postings.credit.values
        .flatMap { listOfNotNull(it.base, it.tax) }
        .distinct()

internal fun VatLedgerRow.hasAny(columns: List<String>): Boolean = columns.any { !amount(it).isZero() }

/** Whether a month text `YYYY-MM` of the pack is before the month (texts of this shape sort as dates). */
internal fun VatMonth.after(until: String?): Boolean = until != null && period.toString() > until
