package bg.taxfiller.engine.rules.vat

import bg.taxfiller.engine.model.Amounts
import bg.taxfiller.engine.model.VatCell
import bg.taxfiller.engine.model.VatCellPart
import bg.taxfiller.engine.model.VatLedgerName
import bg.taxfiller.engine.model.VatLedgerTotals
import bg.taxfiller.engine.model.VatOutcome
import bg.taxfiller.engine.model.VatResult
import java.math.BigDecimal

/**
 * The cells of the return from the sums of the ledgers, by the formulas of `vat-return.yaml` (TX10). A cell is computed when it
 * is first asked for, whatever its place in the form; [VatPackCheck] refuses a formula that reaches itself.
 */
class VatReturnCalculator(
    private val month: VatMonth,
    private val totals: Map<VatLedgerName, VatLedgerTotals>,
) {
    private val done = HashMap<String, VatCell>()
    private val credits = VatCredits(month)

    /** Every cell, in the order of the form. */
    fun cells(): List<VatCell> =
        month.pack.returnDef.cells
            .map { cell(it.cell) }

    fun cell(code: String): VatCell {
        done[code]?.let { return it }
        val def = requireNotNull(month.pack.cell(code)) { "no cell $code" }
        val parts = def.sum.orEmpty().map(::part)
        val cell =
            VatCell(
                cell = def.cell,
                field = def.field,
                name = def.name,
                amount = if (def.entered) entered(def) else limited(def.only, parts.map { it.amount }.total()),
                entered = def.entered,
                explanation = def.explanation,
                parts = parts,
                verify = def.verify,
            )
        done[code] = cell
        return cell
    }

    private fun part(term: VatTerm): VatCellPart {
        val value =
            term.cell?.let { cell(it).amount }
                ?: totals.getValue(requireNotNull(term.ledger)).returnColumns.getValue(requireNotNull(term.column))
        val factor = term.factor?.let { cell(it).amount } ?: BigDecimal.ONE
        val amount = Amounts.round(value.multiply(factor)).multiply(term.sign.toBigDecimal())
        return VatCellPart(term.ledger, term.column, term.cell, term.sign, term.factor, amount)
    }

    private fun limited(
        only: VatOnly?,
        sum: BigDecimal,
    ): BigDecimal =
        when (only) {
            null -> sum
            VatOnly.POSITIVE -> sum.max(ZERO)
            VatOnly.NEGATIVE -> sum.negate().max(ZERO)
        }

    private fun entered(def: VatCellDef): BigDecimal {
        month.input.options.enteredCells[def.cell]
            ?.takeIf { def.role != VatCellRole.COEFFICIENT }
            ?.let { return it }
        return when (def.role) {
            VatCellRole.COEFFICIENT -> month.registrant.coefficient ?: ZERO
            VatCellRole.COVERED -> amountOf(VatCellRole.TO_PAY).min(credits.usable).max(ZERO)
            VatCellRole.PAID -> amountOf(VatCellRole.TO_PAY) - amountOf(VatCellRole.COVERED)
            else -> if (def.afterDeduction) refundDue(def) else ZERO
        }
    }

    /** What is left of a credit in the last month it could be deducted, less what another refund cell already asks for. */
    private fun refundDue(def: VatCellDef): BigDecimal {
        val due = credits.due(amountOf(VatCellRole.COVERED), amountOf(VatCellRole.TO_RECOVER)).map { it.amount }.total()
        val others =
            month.pack.returnDef.cells
                .filter { it.role == VatCellRole.REFUND && it.cell != def.cell }
        return (due - others.map { cell(it.cell).amount }.total()).max(ZERO)
    }

    private fun amountOf(role: VatCellRole): BigDecimal = cell(month.pack.cellOf(role).cell).amount

    /** What the month comes to: paid, asked back, and left open for the next months. */
    fun result(): VatResult {
        val covered = amountOf(VatCellRole.COVERED)
        val payable = amountOf(VatCellRole.PAID)
        val recover = amountOf(VatCellRole.TO_RECOVER)
        val refund =
            month.pack.returnDef.cells
                .filter { it.role == VatCellRole.REFUND }
                .map { cell(it.cell).amount }
                .total()
        val before = credits.before
        val after = before - covered + recover - refund
        return VatResult(
            outcome =
                when {
                    payable.signum() > 0 -> VatOutcome.TO_PAY
                    refund.signum() > 0 -> VatOutcome.TO_REFUND
                    after.signum() > 0 -> VatOutcome.CARRIED_OVER
                    else -> VatOutcome.NOTHING_DUE
                },
            toPay = amountOf(VatCellRole.TO_PAY),
            toRecover = recover,
            coveredByCredit = covered,
            payable = payable,
            refundRequested = refund,
            carriedBefore = before,
            carriedAfter = after,
            openCredits = credits.after(covered, recover, refund),
        )
    }
}
