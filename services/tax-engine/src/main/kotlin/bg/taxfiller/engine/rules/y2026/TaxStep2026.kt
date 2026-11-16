package bg.taxfiller.engine.rules.y2026

import bg.taxfiller.engine.model.Discount
import bg.taxfiller.engine.model.Income
import bg.taxfiller.engine.model.Step
import bg.taxfiller.engine.model.TaxResult
import bg.taxfiller.engine.rules.Money
import java.math.BigDecimal

/**
 * Steps 6 to 9 of the 2026 order: tax due on the base, the cashless-payment credit, the result
 * after tax withheld and advance tax paid, and the early-filing discount.
 */
class TaxStep2026(
    private val run: Run2026,
) {
    fun compute(
        incomes: List<Income>,
        taxableBase: BigDecimal,
    ): TaxResult {
        val rateKey = "rate.annual"
        val rate = run.params.number(rateKey)
        val due = Money.round(Money.percentOf(taxableBase, rate))
        run.steps += Step("tax.due", Messages2026.step("tax.due"), due, run.params.article(rateKey), listOf("base.taxable"), run.incomeRefs)
        val credits = cashlessCredit(due)
        val withheld = Money.round(incomes.sumOf { it.taxWithheld })
        val advance = Money.round(incomes.sumOf { it.advancePaid })
        val result = Money.round(due - credits - withheld - advance)
        run.steps +=
            Step(
                "tax.result",
                Messages2026.step("tax.result"),
                result,
                null,
                listOfNotNull("tax.due", "credit.cashless".takeIf { credits.signum() > 0 }),
                incomes.map { "income:${it.id}" },
            )
        return TaxResult(
            rate = rate.stripTrailingZeros().toPlainString(),
            due = due,
            withheld = withheld,
            advancePaid = advance,
            credits = credits,
            result = result,
            discount = discount(incomes, due, result),
        )
    }

    /** Credit against the tax due for a person who was paid and paid by bank (questionnaire L8), capped. */
    private fun cashlessCredit(due: BigDecimal): BigDecimal {
        if (run.eq("L8", "unsure")) run.warning("relief_answer_unsure", "answer:L8")
        if (!run.eq("L8", "yes")) return Money.zero()
        val share = Money.round(Money.percentOf(due, run.params.number("credit.cashless.rate")))
        val credit = Money.min(Money.min(share, run.params.number("credit.cashless.cap")), due)
        run.steps +=
            Step(
                "credit.cashless",
                Messages2026.step("credit.cashless"),
                Money.round(credit),
                run.params.article("credit.cashless.rate"),
                listOf("tax.due"),
                listOf("answer:L8"),
            )
        return Money.round(credit)
    }

    /**
     * The discount is a share of the tax to pay for income without withholding, capped. It is offered
     * when there is something to pay and no public debt; filing and paying in time is the person's part.
     */
    private fun discount(
        incomes: List<Income>,
        due: BigDecimal,
        result: BigDecimal,
    ): Discount {
        val none = Discount(false, Money.zero())
        val totalBase = incomes.sumOf { it.taxable }
        if (result.signum() <= 0 || totalBase.signum() == 0 || !run.eq("S4", "no")) return none
        val unwithheld = incomes.filter { it.taxWithheld.signum() == 0 }.sumOf { it.taxable }
        val base = Money.min(result, Money.ratio(due, unwithheld, totalBase))
        if (base.signum() == 0) return none
        val share = Money.round(Money.percentOf(base, run.params.number("discount.rate")))
        val amount = Money.round(Money.min(share, run.params.number("discount.cap")))
        run.steps +=
            Step(
                "discount",
                Messages2026.step("discount"),
                amount,
                run.params.article("discount.rate"),
                listOf("tax.result"),
                listOf("answer:S4"),
            )
        return Discount(true, amount)
    }
}
