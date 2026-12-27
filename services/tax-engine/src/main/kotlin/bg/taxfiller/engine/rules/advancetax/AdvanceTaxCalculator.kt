package bg.taxfiller.engine.rules.advancetax

import bg.taxfiller.engine.model.AdvanceTaxCell
import bg.taxfiller.engine.model.AdvanceTaxComputed
import bg.taxfiller.engine.model.AdvanceTaxGroup
import bg.taxfiller.engine.model.AdvanceTaxIncome
import bg.taxfiller.engine.model.AdvanceTaxInput
import bg.taxfiller.engine.model.AdvanceTaxLine
import bg.taxfiller.engine.model.AdvanceTaxQuarter
import bg.taxfiller.engine.model.AdvanceTaxQuarterDate
import bg.taxfiller.engine.model.AdvanceTaxQuarterInput
import bg.taxfiller.engine.model.AdvanceTaxStatus
import bg.taxfiller.engine.model.AdvanceTaxSums
import bg.taxfiller.engine.model.Amounts
import bg.taxfiller.engine.model.RuleDueDate
import bg.taxfiller.engine.model.RuleFinding
import bg.taxfiller.engine.rules.DueDates
import java.math.BigDecimal

/**
 * The advance tax a person owes for the quarters of a year (TX23): taxable income after statutory expenses less the own contributions of
 * the same quarter, times the rate. Each quarter stands alone, as the act says; the sums of the year are shown beside it. Income a payer
 * withheld from is listed and never taxed again.
 */
class AdvanceTaxCalculator(
    private val pack: AdvanceTaxPack,
    dates: DueDates,
) {
    private val main = pack.main

    /** One date for each quarter with advance tax: a quarter the deadline rule does not have (the fourth) has none. */
    private val due: Map<String, RuleDueDate> = dates.of(main.deadline).associateBy { it.period }

    /** The four quarters with the date of each, for the form. */
    fun quarterDates(): List<AdvanceTaxQuarterDate> = QUARTERS.map { AdvanceTaxQuarterDate(it, periodOf(it), due[periodOf(it)]) }

    /** A quarter whose incomes are not known (`incomes` left out) is not computed: what was paid for it still counts in the year. */
    fun compute(input: AdvanceTaxInput): AdvanceTaxComputed {
        var soFar = AdvanceTaxSums.NONE
        val known = mutableListOf<AdvanceTaxQuarterInput>()
        val quarters = mutableListOf<AdvanceTaxQuarter>()
        input.quarters.sortedBy { it.quarter }.forEach { q ->
            val incomes = q.incomes
            if (incomes == null) {
                soFar += AdvanceTaxSums.NONE.copy(paid = q.paid)
            } else {
                val computed = quarter(q, incomes, soFar)
                soFar = computed.yearToDate
                known += q
                quarters += computed
            }
        }
        return AdvanceTaxComputed(quarters, findings(known, quarters), topics(quarters))
    }

    private fun periodOf(quarter: Int) = "${main.taxYear}-Q$quarter"

    private fun quarter(
        input: AdvanceTaxQuarterInput,
        incomes: List<AdvanceTaxIncome>,
        before: AdvanceTaxSums,
    ): AdvanceTaxQuarter {
        val period = periodOf(input.quarter)
        val lines = incomes.map(::line)
        val date = due[period]
        val groups = if (date == null) emptyList() else groups(lines, input.contributions ?: Amounts.NONE)
        val sums =
            AdvanceTaxSums(
                income = lines.total { it.amount },
                expenses = lines.total { it.expenses },
                taxable = lines.total { it.taxable },
                contributions = input.contributions ?: Amounts.NONE,
                base = groups.fold(Amounts.NONE) { sum, g -> sum + g.base },
                tax = groups.fold(Amounts.NONE) { sum, g -> sum + g.tax },
                withheld = lines.total { it.withheld },
                paid = input.paid,
            )
        val status =
            when {
                date == null -> AdvanceTaxStatus.NO_ADVANCE_BY_LAW
                sums.tax.signum() > 0 -> AdvanceTaxStatus.OWED
                else -> AdvanceTaxStatus.NOTHING_OWED
            }
        return AdvanceTaxQuarter(
            quarter = input.quarter,
            period = period,
            status = status,
            explanation = main.statuses.getValue(status),
            lines = lines,
            groups = groups,
            sums = sums,
            yearToDate = before + sums,
            toPay = (sums.tax - input.paid).max(Amounts.NONE),
            overpaid = (input.paid - sums.tax).max(Amounts.NONE),
            due = date,
            cells = if (status == AdvanceTaxStatus.OWED) cells(groups) else emptyList(),
        )
    }

    private fun line(income: AdvanceTaxIncome): AdvanceTaxLine {
        val kind = requireNotNull(pack.kind(income.kind))
        val expenses = Amounts.round(Amounts.percentOf(income.amount, kind.expensePercent))
        return AdvanceTaxLine(
            kind = kind.code,
            name = kind.name,
            group = kind.group,
            ref = income.ref,
            amount = income.amount,
            expensePercent = Amounts.percentText(kind.expensePercent),
            expenses = expenses,
            taxable = income.amount - expenses,
            payerWithholds = income.payerWithholds,
            withheld = income.withheld ?: Amounts.NONE,
            explanation = if (income.payerWithholds) main.withheldExplanation else main.lineExplanation,
            legalRef = kind.legalRef,
        )
    }

    /** The contributions of the quarter reduce the groups in the order of the pack, each at most to zero. */
    private fun groups(
        lines: List<AdvanceTaxLine>,
        contributions: BigDecimal,
    ): List<AdvanceTaxGroup> {
        var left = contributions
        return main.groups.mapNotNull { def ->
            val own = lines.filter { it.group == def.key && !it.payerWithholds }
            if (own.isEmpty()) return@mapNotNull null
            val taxable = own.total { it.taxable }
            val used = left.min(taxable)
            left -= used
            AdvanceTaxGroup(
                group = def.key,
                name = def.name,
                taxable = taxable,
                contributions = used,
                base = taxable - used,
                percent = Amounts.percentText(main.taxPercent),
                tax = Amounts.round(Amounts.percentOf(taxable - used, main.taxPercent)),
                explanation = def.explanation,
                legalRef = def.legalRef,
            )
        }
    }

    private fun cells(groups: List<AdvanceTaxGroup>): List<AdvanceTaxCell> {
        val filer = cell(main.form.filer, main.form.filerValue)
        return listOf(filer) +
            groups.filter { it.tax.signum() > 0 }.map { g ->
                cell(main.groups.first { it.key == g.group }.cell, Amounts.round(g.tax).toPlainString())
            }
    }

    private fun cell(
        def: AdvanceTaxCellDef,
        value: String,
    ) = AdvanceTaxCell(def.key, def.part, def.row, def.column, def.name, value, def.verify)

    private fun findings(
        inputs: List<AdvanceTaxQuarterInput>,
        quarters: List<AdvanceTaxQuarter>,
    ): List<RuleFinding> {
        val last = quarters.lastOrNull()?.quarter ?: 0
        val missing = (1..last) - quarters.map { it.quarter }.toSet()
        return missing.map { pack.book.finding(QUARTER_MISSING, periodOf(it)) } +
            inputs.zip(quarters).flatMap { (input, computed) -> quarterFindings(input, computed, last) }
    }

    private fun quarterFindings(
        input: AdvanceTaxQuarterInput,
        computed: AdvanceTaxQuarter,
        last: Int,
    ): List<RuleFinding> {
        val used = computed.groups.fold(Amounts.NONE) { sum, g -> sum + g.contributions }
        val contributions = input.contributions
        val codes =
            listOf(
                CONTRIBUTIONS_MISSING to (contributions == null && computed.groups.isNotEmpty()),
                CONTRIBUTIONS_UNUSED to (contributions != null && computed.groups.isNotEmpty() && contributions > used),
                EARLIER_UNPAID to (computed.quarter < last && computed.toPay.signum() > 0),
                OVERPAID to (computed.status != AdvanceTaxStatus.NO_ADVANCE_BY_LAW && computed.overpaid.signum() > 0),
                PAID_WITHOUT_DUTY to (computed.status == AdvanceTaxStatus.NO_ADVANCE_BY_LAW && input.paid.signum() > 0),
            )
        return codes.filter { it.second }.map { pack.book.finding(it.first, computed.period) } +
            input.incomes.orEmpty().flatMap { incomeFindings(it, computed.period) }
    }

    private fun incomeFindings(
        income: AdvanceTaxIncome,
        period: String,
    ): List<RuleFinding> {
        val line = line(income)
        val most = Amounts.round(Amounts.percentOf(line.taxable, main.taxPercent))
        val ref = income.ref ?: period
        return listOfNotNull(
            pack.book.finding(WITHHELD_CONTRADICTION, ref, "withheld").takeIf { !income.payerWithholds && line.withheld.signum() > 0 },
            // no tax is withheld in the fourth quarter unless the person asked, so its absence means nothing there
            pack.book.finding(WITHHELD_MISSING, ref, "withheld").takeIf {
                income.payerWithholds && income.withheld == null && period in due
            },
            pack.book.finding(WITHHELD_TOO_HIGH, ref, "withheld").takeIf { income.payerWithholds && line.withheld > most },
        )
    }

    private fun topics(quarters: List<AdvanceTaxQuarter>): Set<String> =
        setOfNotNull(
            SHARED_CONTRIBUTIONS.takeIf { quarters.any { q -> q.groups.size > 1 && q.sums.contributions.signum() > 0 } },
            FORM.takeIf { quarters.any { it.cells.isNotEmpty() } },
        )

    private fun List<AdvanceTaxLine>.total(of: (AdvanceTaxLine) -> BigDecimal): BigDecimal =
        fold(Amounts.NONE) { sum, line -> sum + of(line) }

    /** The rules this calculator may report, and the topics of its notes. */
    companion object {
        /** The quarters of a year. */
        val QUARTERS = 1..4
        const val QUARTER_MISSING = "advance_tax.quarter_missing"
        const val CONTRIBUTIONS_MISSING = "advance_tax.contributions_missing"
        const val CONTRIBUTIONS_UNUSED = "advance_tax.contributions_unused"
        const val EARLIER_UNPAID = "advance_tax.earlier_unpaid"
        const val OVERPAID = "advance_tax.overpaid"
        const val PAID_WITHOUT_DUTY = "advance_tax.paid_without_duty"
        const val WITHHELD_CONTRADICTION = "advance_tax.withheld_contradiction"
        const val WITHHELD_MISSING = "advance_tax.withheld_missing"
        const val WITHHELD_TOO_HIGH = "advance_tax.withheld_too_high"
        val RULES =
            setOf(
                QUARTER_MISSING,
                CONTRIBUTIONS_MISSING,
                CONTRIBUTIONS_UNUSED,
                EARLIER_UNPAID,
                OVERPAID,
                PAID_WITHOUT_DUTY,
                WITHHELD_CONTRADICTION,
                WITHHELD_MISSING,
                WITHHELD_TOO_HIGH,
            )
        const val SHARED_CONTRIBUTIONS = "SHARED_CONTRIBUTIONS"
        const val FORM = "FORM"
    }
}
