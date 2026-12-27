package bg.taxfiller.engine.rules.vat

import bg.taxfiller.engine.model.VatComputed
import bg.taxfiller.engine.model.VatFinding
import bg.taxfiller.engine.model.VatLedgerName
import bg.taxfiller.engine.model.VatReturnInput

/** A computed month and what its files are written from. */
class VatCalculation(
    val computed: VatComputed,
    val checked: VatChecked,
)

/** One month from the ledgers to the return, the VIES declaration and the findings (TX10). Pure: same input, same answer. */
class VatCalculator(
    private val pack: VatPack,
    identifiers: HomeIdentifierCheck,
) {
    private val checks: List<VatCheck> =
        listOf(
            VatPeriodCheck(),
            VatSeriesCheck(),
            VatRowStructureCheck(),
            VatRowWarningCheck(identifiers),
            VatProtocolCheck(),
            VatResultCheck(),
            VatViesCheck(),
            VatFieldCheck(),
        )

    fun compute(input: VatReturnInput): VatCalculation {
        val month = VatMonth(pack, input)
        val totals = VatLedgerName.entries.associateWith(month::totals)
        val calculator = VatReturnCalculator(month, totals)
        val checked = VatChecked(month, calculator.cells(), totals, VatViesBuilder.build(month), calculator.result())
        val computed =
            VatComputed(
                sales = month.rows(VatLedgerName.SALES),
                purchases = month.rows(VatLedgerName.PURCHASES),
                cells = checked.cells,
                salesTotals = totals.getValue(VatLedgerName.SALES),
                purchaseTotals = totals.getValue(VatLedgerName.PURCHASES),
                vies = checked.vies,
                result = checked.result,
                findings = checks.flatMap { it.check(checked) }.sortedWith(ORDER),
            )
        return VatCalculation(computed, checked)
    }

    private companion object {
        /** Blocking first, then ledger and row; findings of one place keep the order of the checks. */
        val ORDER: Comparator<VatFinding> = compareBy({ it.severity }, { it.ledger }, { it.row })
    }
}
