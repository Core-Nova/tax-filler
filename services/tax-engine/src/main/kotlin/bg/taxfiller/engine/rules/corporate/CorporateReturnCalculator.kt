package bg.taxfiller.engine.rules.corporate

import bg.taxfiller.engine.model.Amounts
import bg.taxfiller.engine.model.CorporateForecastInterest
import bg.taxfiller.engine.model.CorporateLine
import bg.taxfiller.engine.model.CorporateReturnComputed
import bg.taxfiller.engine.model.CorporateReturnInput
import bg.taxfiller.engine.model.CorporateSection
import bg.taxfiller.engine.model.CorporateStatements
import bg.taxfiller.engine.model.CorporateSummary
import bg.taxfiller.engine.model.RuleFinding
import bg.taxfiller.engine.rules.DueDates
import java.math.BigDecimal

/**
 * The yearly company tax (TX13), from the accounting result to what is owed: the order of the lines is that of part V of the return. The
 * input's codes are known to exist. Every figure is a line of the working paper with its source, rule and article.
 */
class CorporateReturnCalculator(
    private val pack: CorporatePack,
    private val dates: DueDates,
) {
    private val paper = CorporatePaper(pack)
    private val adjustments = CorporateAdjustments(pack, paper)

    fun compute(input: CorporateReturnInput): CorporateReturnComputed {
        val entity = requireNotNull(pack.entity(input.entityKind))
        val s = input.statements
        val accounting = s.income - s.expenses
        val base = accounting - s.separateIncome + s.separateExpenses
        val plan = input.depreciation?.let { CorporateAssetPlan(pack, paper).compute(it) }
        val adjusted =
            adjustments.entered(input.adjustments) + (plan?.part ?: CorporatePart()) +
                adjustments.donations(input.donations, accounting.max(Amounts.NONE)) +
                (input.interest?.let { adjustments.thinCapitalisation(it, accounting) } ?: CorporatePart())
        val before = base + adjusted.total(CorporateSection.INCREASES) - adjusted.total(CorporateSection.DECREASES)
        val losses = CorporateLosses(pack, paper).compute(input.losses, before)
        val changes = adjusted + losses.part
        val expenses = input.expenseTax?.let { CorporateExpenseTax(pack).compute(it) } ?: CorporatePart()
        val interest = interest(input, before - losses.used, entity)
        val summary = summary(input, entity, Totals(accounting, before, losses.used, changes, expenses, interest?.amount))
        val register = adjustments.register(input.openDifferences, changes.lines)
        val findings =
            changes.findings + adjustments.registerFindings(register) + expenses.findings + findings(input, summary, interest)
        return CorporateReturnComputed(
            summary = summary,
            workingPaper =
                accounts(s, accounting, base) + changes.lines + result(summary) + tax(summary, input, entity, interest) + expenses.lines +
                    totals(summary),
            assets = plan?.assets.orEmpty(),
            losses = losses.losses,
            differences = register,
            interest = interest,
            due = due(entity, summary),
            findings = findings,
            topics = changes.topics + expenses.topics + topics(input, interest),
        )
    }

    private data class Totals(
        val accounting: BigDecimal,
        val before: BigDecimal,
        val lossUsed: BigDecimal,
        val changes: CorporatePart,
        val expenses: CorporatePart,
        val interest: BigDecimal?,
    )

    private fun summary(
        input: CorporateReturnInput,
        entity: CorporateEntityDef,
        totals: Totals,
    ): CorporateSummary {
        val result = totals.before - totals.lossUsed
        val profit = result.max(Amounts.NONE)
        val tax = Amounts.round(Amounts.percentOf(profit, entity.taxPercent))
        val relief = input.relief.min(tax)
        val annual = tax - relief
        val paid = input.advances?.paid ?: Amounts.NONE
        val toPay = (annual - paid).max(Amounts.NONE)
        val expenseTax = totals.expenses.total(CorporateSection.EXPENSE_TAX)
        val interest = totals.interest ?: Amounts.NONE
        return CorporateSummary(
            accountingResult = totals.accounting,
            increases = totals.changes.total(CorporateSection.INCREASES),
            decreases = totals.changes.total(CorporateSection.DECREASES),
            taxResult = result,
            taxProfit = profit,
            taxLoss = result.negate().max(Amounts.NONE),
            lossUsed = totals.lossUsed,
            taxPercent = Amounts.percentText(entity.taxPercent),
            tax = tax,
            relief = relief,
            annualTax = annual,
            advancesPaid = paid,
            toPay = toPay,
            overpaid = (paid - annual).max(Amounts.NONE),
            expenseTax = expenseTax,
            interest = interest,
            totalDue = toPay + expenseTax + interest,
        )
    }

    private fun interest(
        input: CorporateReturnInput,
        result: BigDecimal,
        entity: CorporateEntityDef,
    ): CorporateForecastInterest? {
        val advances = input.advances ?: return null
        val tax = Amounts.round(Amounts.percentOf(result.max(Amounts.NONE), entity.taxPercent))
        return CorporateForecasts(pack).interest(advances, tax - input.relief.min(tax))
    }

    private fun accounts(
        s: CorporateStatements,
        accounting: BigDecimal,
        base: BigDecimal,
    ): List<CorporateLine> =
        listOfNotNull(
            entered(CorporateLines.INCOME, s.income),
            s.netSales?.let { entered(CorporateLines.NET_SALES, it) },
            entered(CorporateLines.EXPENSES, s.expenses),
            signed(CorporateLines.ACCOUNTING_PROFIT, CorporateLines.ACCOUNTING_LOSS, accounting),
            entered(CorporateLines.SEPARATE_INCOME, s.separateIncome).takeIf { it.amount.signum() > 0 },
            entered(CorporateLines.SEPARATE_EXPENSES, s.separateExpenses).takeIf { it.amount.signum() > 0 },
            signed(CorporateLines.BASE_PROFIT, CorporateLines.BASE_LOSS, base),
        )

    private fun result(summary: CorporateSummary): List<CorporateLine> =
        listOf(
            computed(CorporateLines.INCREASES, summary.increases),
            computed(CorporateLines.DECREASES, summary.decreases),
            signed(CorporateLines.TAX_PROFIT, CorporateLines.TAX_LOSS, summary.taxResult),
        )

    private fun tax(
        summary: CorporateSummary,
        input: CorporateReturnInput,
        entity: CorporateEntityDef,
        interest: CorporateForecastInterest?,
    ): List<CorporateLine> =
        listOfNotNull(
            paper
                .line(
                    CorporateLines.TAX,
                    CorporateFigure(summary.tax, summary.taxProfit, summary.taxPercent),
                ).copy(legalRef = entity.legalRef),
            entered(CorporateLines.RELIEF, summary.relief).takeIf { input.relief.signum() > 0 },
            computed(CorporateLines.ANNUAL_TAX, summary.annualTax),
            entered(CorporateLines.ADVANCES_PAID, summary.advancesPaid),
            computed(CorporateLines.TO_PAY, summary.toPay).takeIf { summary.overpaid.signum() == 0 },
            computed(CorporateLines.OVERPAID, summary.overpaid).takeIf { summary.overpaid.signum() > 0 },
            interest?.let { paper.line(CorporateLines.INTEREST, CorporateFigure(summary.interest, it.base, it.percent)) },
        )

    private fun totals(summary: CorporateSummary): List<CorporateLine> =
        listOfNotNull(
            computed(CorporateLines.EXPENSE_TAX, summary.expenseTax).takeIf { it.amount.signum() > 0 },
            computed(CorporateLines.TOTAL_DUE, summary.totalDue),
        )

    private fun entered(
        key: String,
        amount: BigDecimal,
    ) = paper.line(key, CorporateFigure(amount, entered = true))

    private fun computed(
        key: String,
        amount: BigDecimal,
    ) = paper.line(key, CorporateFigure(amount))

    /** The form has one row for a profit and one for a loss, both without a sign. */
    private fun signed(
        profit: String,
        loss: String,
        amount: BigDecimal,
    ) = computed(if (amount.signum() < 0) loss else profit, amount.abs())

    private fun due(
        entity: CorporateEntityDef,
        summary: CorporateSummary,
    ) = (
        entity.deadlines +
            listOfNotNull(
                pack.parts.expenseTax.deadline
                    .takeIf { summary.expenseTax.signum() > 0 },
            )
    ).flatMap(dates::of)

    private fun findings(
        input: CorporateReturnInput,
        summary: CorporateSummary,
        interest: CorporateForecastInterest?,
    ): List<RuleFinding> {
        val s = input.statements
        val inconsistent = (s.netSales ?: Amounts.NONE) > s.income || s.separateIncome > s.income || s.separateExpenses > s.expenses
        val codes =
            listOf(
                Triple(CorporateRules.STATEMENTS_INCONSISTENT, inconsistent, "statements"),
                Triple(CorporateRules.ADVANCES_MISSING, input.advances == null && summary.annualTax.signum() > 0, "advances"),
                Triple(CorporateRules.INTEREST_RATE_MISSING, interest != null && interest.amount == null, "advances"),
            )
        return codes.filter { it.second }.map { pack.book.finding(it.first, field = it.third) }
    }

    private fun topics(
        input: CorporateReturnInput,
        interest: CorporateForecastInterest?,
    ): Set<String> =
        setOfNotNull(
            CorporateTopics.RETURN,
            input.entityKind,
            CorporateTopics.RELIEF.takeIf { input.relief.signum() > 0 },
            CorporateTopics.FORECAST_INTEREST.takeIf { interest != null },
        )
}
