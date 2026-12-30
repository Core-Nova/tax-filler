package bg.taxfiller.engine.rules.vat

import bg.taxfiller.engine.model.VatFinding
import bg.taxfiller.engine.model.VatLedgerName
import bg.taxfiller.engine.model.VatOpenCredit
import java.math.BigDecimal
import java.time.Month
import java.time.YearMonth

/** The month itself: inside these rules, inside the registration, not in the future, filed or not. */
internal class VatPeriodCheck : VatCheck {
    override fun check(checked: VatChecked): List<VatFinding> {
        val month = checked.month
        val main = checked.pack.main
        val period = month.period
        val valid =
            period in YearMonth.parse(main.firstPeriod)..YearMonth.parse(main.lastPeriod) &&
                month.input.asOf.let { it == null || period <= YearMonth.from(it) } &&
                month.registrant.registeredFrom.let { it == null || it <= period.atEndOfMonth() } &&
                month.registrant.registeredTo.let { it == null || it >= period.atDay(1) }
        return listOfNotNull(
            checked.pack.finding(VatRules.PERIOD_VALID).takeUnless { valid },
            checked.pack.finding(VatRules.PERIOD_ALREADY_FILED).takeIf { month.input.options.alreadyFiled },
        )
    }
}

/** The cells a person enters: the coefficient, how the result is covered and paid, and the refund. */
internal class VatResultCheck : VatCheck {
    override fun check(checked: VatChecked): List<VatFinding> {
        val partial = coefficient(checked) + annualAdjustment(checked)
        return partial + totals(checked) + refund(checked) + credits(checked)
    }

    private fun coefficient(checked: VatChecked): List<VatFinding> {
        val value = checked.month.registrant.coefficient
        val cell = checked.pack.cellOf(VatCellRole.COEFFICIENT).cell
        val partial =
            checked.pack.returnDef.cells
                .flatMap { it.sum.orEmpty() }
                .filter { it.factor == cell }
                .mapNotNull { it.cell }
        val missing = value == null && partial.any { !checked.cell(it).isZero() }
        val outside = value != null && (value.signum() < 0 || value > BigDecimal.ONE)
        return listOfNotNull(at(checked, VatRules.RETURN_COEFFICIENT, cell).takeIf { missing || outside })
    }

    /** The partial credit is recalculated in the last month of the year, or of the registration (ЗДДС чл. 73, ал. 6 to 8). */
    private fun annualAdjustment(checked: VatChecked): List<VatFinding> {
        val registrant = checked.month.registrant
        val period = checked.month.period
        val last = period.month == Month.DECEMBER || registrant.registeredTo?.let(YearMonth::from) == period
        val cell =
            checked.pack.returnDef.cells
                .first { it.yearAdjustment }
                .cell
        val missing = last && registrant.coefficient != null && checked.cell(cell).isZero()
        return listOf(at(checked, VatRules.RETURN_ANNUAL_ADJUSTMENT, cell)).filter { missing }
    }

    private fun totals(checked: VatChecked): List<VatFinding> {
        val known =
            checked.pack.returnDef.cells
                .filter { it.entered && it.role != VatCellRole.COEFFICIENT }
        val entered = checked.month.input.options.enteredCells
        val covered = checked.pack.cellOf(VatCellRole.COVERED).cell
        val paid = checked.pack.cellOf(VatCellRole.PAID).cell
        val r = checked.result
        val wrong =
            entered.keys.filterNot { cell -> known.any { it.cell == cell } } +
                known.map { it.cell }.filter { checked.cell(it).signum() < 0 } +
                listOf(covered).filter { r.coveredByCredit > checked.credits.usable } +
                listOf(paid).filter { (r.coveredByCredit + r.payable).compareTo(r.toPay) != 0 } +
                known
                    .filter {
                        it.role == VatCellRole.REFUND &&
                            r.carriedAfter.signum() < 0 &&
                            !checked
                                .cell(
                                    it.cell,
                                ).isZero()
                    }.map { it.cell }
        return wrong.distinct().map { at(checked, VatRules.RETURN_TOTALS, it) }
    }

    /** VAT to recover with no word about the refund, or a refund cell the law has ended. */
    private fun refund(checked: VatChecked): List<VatFinding> {
        val refunds =
            checked.pack.returnDef.cells
                .filter { it.role == VatCellRole.REFUND }
        val entered = checked.month.input.options.enteredCells
        val open = checked.result.toRecover.signum() > 0 && refunds.none { it.cell in entered }
        val unanswered = open && due(checked).isEmpty()
        val ended = refunds.filter { checked.month.after(it.until) && !checked.cell(it.cell).isZero() }.map { it.cell }
        val cells = ended + listOf(checked.pack.cellOf(VatCellRole.TO_RECOVER).cell).filter { unanswered }
        return cells.map { at(checked, VatRules.REFUND_CELLS, it) }
    }

    private fun due(checked: VatChecked): List<VatOpenCredit> =
        checked.credits.due(checked.result.coveredByCredit, checked.result.toRecover)

    /** How long an earlier credit may be deducted: its month is not known, its months have passed, or this is the last one. */
    private fun credits(checked: VatChecked): List<VatFinding> {
        val covered = checked.pack.cellOf(VatCellRole.COVERED).cell
        val refund =
            checked.pack.returnDef.cells
                .first { it.afterDeduction }
                .cell
        val due = due(checked)
        return listOfNotNull(
            at(checked, VatRules.REFUND_CREDIT_MONTH, covered).takeIf { checked.credits.monthUnknown },
            at(checked, VatRules.REFUND_CREDIT_EXPIRED, covered).takeIf { checked.credits.expired.isNotEmpty() },
            at(checked, VatRules.REFUND_LAST_MONTH, refund).takeIf { due.isNotEmpty() },
            at(checked, VatRules.REFUND_ADDED_CREDIT, refund).takeIf { due.size > 1 },
        )
    }

    private fun at(
        checked: VatChecked,
        code: String,
        cell: String,
    ): VatFinding = checked.pack.finding(code, VatPlace(cell = cell))
}

/** The VIES declaration: whether it is needed, its partners and its sums. */
internal class VatViesCheck : VatCheck {
    override fun check(checked: VatChecked): List<VatFinding> {
        val pack = checked.pack
        val month = checked.month
        val file = pack.file(VatFileContent.VIES).name
        val vies = checked.vies
        val noLines = vies.required && vies.rows.isEmpty() && vies.callOff.isEmpty()
        val noCallOff = VatViesBuilder.hasCallOffRows(month) && vies.callOff.isEmpty()
        val sales = checked.totals.getValue(VatLedgerName.SALES).returnColumns
        val def = pack.returnDef.vies
        val differ =
            mapOf(def.goods to vies.goods, def.triangular to vies.triangular, def.services to vies.services)
                .filter { (column, sum) -> !noLines && sales.getValue(column).compareTo(sum) != 0 }
        val rows =
            vies.rows.filterNot { knownPrefix(month, it.partnerVatNumber, !it.services.isZero()) }.map { it.number } +
                vies.callOff.filterNot { knownPrefix(month, it.partnerVatNumber, false) }.map { it.number }
        return listOfNotNull(pack.finding(VatRules.VIES_REQUIRED, VatPlace(file = file)).takeIf { noLines || noCallOff }) +
            rows.map { pack.finding(VatRules.VIES_PARTNER_PREFIX, VatPlace(number = it, file = file)) } +
            differ.keys.map { c ->
                pack.finding(
                    VatRules.VIES_TOTALS,
                    VatPlace(
                        file = file,
                        cell =
                            pack
                                .ledger(VatLedgerName.SALES)
                                .columns
                                .first {
                                    it.column ==
                                        c
                                }.cell,
                    ),
                )
            }
    }

    private fun knownPrefix(
        month: VatMonth,
        number: String,
        services: Boolean,
    ): Boolean {
        val id = number.trim().uppercase()
        val period = month.period.toString()
        return month.pack.main.memberStates
            .any { id.startsWith(it.prefix) && id.length > it.prefix.length } ||
            month.pack.main.otherPrefixes.any {
                id.startsWith(it.prefix) && (it.services || !services) && period >= it.from.orEmpty() && !month.after(it.until)
            }
    }
}
