package bg.taxfiller.engine.rules.vat

import bg.taxfiller.engine.model.Amounts
import bg.taxfiller.engine.model.VatDocumentKind
import bg.taxfiller.engine.model.VatLedgerName
import bg.taxfiller.engine.model.VatLedgerRow
import bg.taxfiller.engine.model.VatLedgerTotals
import bg.taxfiller.engine.model.VatRegistrant
import bg.taxfiller.engine.model.VatReturnInput
import java.math.BigDecimal
import java.time.YearMonth

internal val ZERO: BigDecimal = BigDecimal.ZERO.setScale(Amounts.SCALE)

internal fun Iterable<BigDecimal>.total(): BigDecimal = fold(ZERO, BigDecimal::add)

internal fun BigDecimal.isZero(): Boolean = signum() == 0

/** Checks the check digits of an identifier of the pack's own country (company or person); the caller wires the country's schemes. */
fun interface HomeIdentifierCheck {
    fun isValid(number: String): Boolean
}

/**
 * One month as the calculation and the checks see it: the input with the total columns of the sales rows filled in where the
 * caller left them out, and the sums of both ledgers.
 */
class VatMonth(
    val pack: VatPack,
    val input: VatReturnInput,
) {
    val period: YearMonth = YearMonth.parse(input.period)
    val registrant: VatRegistrant = input.registrant
    val registration: VatRegistrationKind = pack.registration(registrant.registrationKind)
    private val rows: Map<VatLedgerName, List<VatLedgerRow>> =
        VatLedgerName.entries.associateWith { name -> input.rows(name).map { pack.withTotals(name, it) } }

    /** The purchase ledger is left out, as a reduced registration may: its file has one empty record. */
    val purchasesLeftOut: Boolean = registration.purchasesOptional && input.purchases.isEmpty()

    fun rows(ledger: VatLedgerName): List<VatLedgerRow> = rows.getValue(ledger)

    /** Every row with its ledger, sales first. */
    fun allRows(): List<Pair<VatLedgerName, VatLedgerRow>> = VatLedgerName.entries.flatMap { l -> rows(l).map { l to it } }

    /** Whether the amounts of [row] count in the return. */
    fun counts(
        ledger: VatLedgerName,
        row: VatLedgerRow,
    ): Boolean = pack.documentType(row.documentType)?.returnLedgers?.contains(ledger) ?: false

    fun totals(ledger: VatLedgerName): VatLedgerTotals {
        val all = rows(ledger)
        val counted = all.filter { counts(ledger, it) }
        val columns = pack.ledger(ledger).amountColumns
        return VatLedgerTotals(
            rows = if (ledger == VatLedgerName.PURCHASES && purchasesLeftOut) 1 else all.size,
            columns = columns.associateWith { c -> all.map { it.amount(c) }.total() },
            returnColumns = columns.associateWith { c -> counted.map { it.amount(c) }.total() },
        )
    }
}

/** [row] with the total columns it leaves out filled in; a type whose total is entered freely keeps its amounts. */
internal fun VatPack.withTotals(
    ledger: VatLedgerName,
    row: VatLedgerRow,
): VatLedgerRow {
    if (documentType(row.documentType)?.freeTotal == true) return row
    val missing = ledger(ledger).totals.filterKeys { it !in row.amounts }
    if (missing.isEmpty()) return row
    return row.copy(amounts = missing.mapValues { (_, parts) -> parts.map(row::amount).total() } + row.amounts)
}

/** The documents of our own numbered series: invoices and notes, also of the cash scheme. */
internal fun VatDocumentTypeDef.isInvoice(): Boolean = role == VatDocumentRole.INVOICE || role == VatDocumentRole.CASH

internal fun VatPack.isNegative(kind: VatDocumentKind): Boolean = kind in postings.negativeKinds
