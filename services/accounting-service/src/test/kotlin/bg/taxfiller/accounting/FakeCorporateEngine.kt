package bg.taxfiller.accounting

import bg.taxfiller.accounting.model.BgEn
import bg.taxfiller.accounting.model.EngineNote
import bg.taxfiller.accounting.model.Severity
import bg.taxfiller.accounting.model.corporate.Asset
import bg.taxfiller.accounting.model.corporate.AssetYear
import bg.taxfiller.accounting.model.corporate.ComputedYear
import bg.taxfiller.accounting.model.corporate.CorporateBasis
import bg.taxfiller.accounting.model.corporate.CorporateEngine
import bg.taxfiller.accounting.model.corporate.CorporateFinding
import bg.taxfiller.accounting.model.corporate.CorporateInputs
import bg.taxfiller.accounting.model.corporate.CorporateResult
import bg.taxfiller.accounting.model.corporate.CorporateSummary
import bg.taxfiller.accounting.model.corporate.DifferenceYear
import bg.taxfiller.accounting.model.corporate.LossYear
import bg.taxfiller.accounting.model.corporate.PaperLine
import bg.taxfiller.accounting.model.corporate.TaxLoss
import bg.taxfiller.accounting.model.corporate.YearDue
import java.math.BigDecimal
import java.time.LocalDate
import java.util.concurrent.CopyOnWriteArrayList

/**
 * tax-engine's company tax with round made-up numbers: a tax of 10%, a tenth of every asset written off a year, losses used
 * whole and for five years. A statement income of [BLOCKED_INCOME] is an answer that blocks filing.
 */
class FakeCorporateEngine : CorporateEngine {
    val asked = CopyOnWriteArrayList<CorporateInputs>()

    @Volatile var failure: RuntimeException? = null

    fun reset() {
        asked.clear()
        failure = null
    }

    override fun compute(
        taxYear: Int,
        inputs: CorporateInputs,
    ): CorporateResult {
        failure?.let { throw it }
        asked += inputs
        val statements = inputs.statements!!
        val result = statements.income - statements.expenses
        val blocked = statements.income.compareTo(BLOCKED_INCOME) == 0
        val finding = CorporateFinding("corporate.example", Severity.BLOCKS_FILING, null, null, TEXT, null)
        val year =
            ComputedYear(
                summary = summary(result),
                workingPaper = listOf(line(result)),
                assets = inputs.assets.map { asset(it) },
                losses = inputs.losses.map { loss(taxYear, it, result.max(NONE)) },
                differences =
                    inputs.openDifferences.map { DifferenceYear(it.code, TEXT, it.amount, NONE, NONE, it.amount) },
                interest = null,
                due = listOf(YearDue("example", TEXT, "$taxYear", LocalDate.of(taxYear + 1, 6, 30), null, "чл. 0")),
                findings = listOf(finding).filter { blocked },
                blocked = blocked,
            )
        val basis = CorporateBasis(taxYear, "EUR", "$taxYear.0.0", "checksum", listOf(EngineNote("form_rows", TEXT)), emptyList())
        return CorporateResult(basis, inputs.entityKind, "0000", false, TEXT, year)
    }

    private fun summary(result: BigDecimal): CorporateSummary {
        val profit = result.max(NONE)
        val tax = profit.multiply(BigDecimal("0.10")).setScale(2)
        return CorporateSummary(
            accountingResult = result,
            increases = NONE,
            decreases = NONE,
            taxResult = result,
            taxProfit = profit,
            taxLoss = result.negate().max(NONE),
            lossUsed = NONE,
            taxPercent = BigDecimal.TEN,
            tax = tax,
            relief = NONE,
            annualTax = tax,
            advancesPaid = NONE,
            toPay = tax,
            overpaid = NONE,
            expenseTax = NONE,
            interest = NONE,
            totalDue = tax,
        )
    }

    private fun line(result: BigDecimal) =
        PaperLine("ACCOUNTS", "ACCOUNTING_PROFIT", null, "0000", "1", TEXT, null, null, result, false, null, TEXT, "чл. 0", false)

    private fun asset(it: Asset): AssetYear {
        val tenth = it.taxValue.divide(BigDecimal.TEN).setScale(2)
        val accumulated = it.accumulated + tenth
        return AssetYear(
            it.ref,
            it.category,
            it.taxValue,
            BigDecimal.TEN,
            BigDecimal.TEN,
            it.months,
            tenth,
            accumulated,
            it.taxValue - accumulated,
        )
    }

    private fun loss(
        taxYear: Int,
        it: TaxLoss,
        profit: BigDecimal,
    ): LossYear {
        val open = it.amount - it.used
        val expired = taxYear - it.year > YEARS
        val used = if (expired || it.foreign) NONE else open.min(profit)
        val left = open - used
        return LossYear(it.year, it.foreign, open, used, left, expired, (it.year + YEARS).takeIf { _ -> left.signum() > 0 && !expired })
    }

    companion object {
        val BLOCKED_INCOME = BigDecimal("666.00")
        private const val YEARS = 5
        private val NONE = BigDecimal("0.00")
        private val TEXT = BgEn("пример", "example")
    }
}
