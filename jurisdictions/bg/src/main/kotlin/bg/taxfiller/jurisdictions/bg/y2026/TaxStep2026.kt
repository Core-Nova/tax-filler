package bg.taxfiller.jurisdictions.bg.y2026

import bg.taxfiller.jurisdictions.bg.Money
import bg.taxfiller.jurisdictions.bg.model.Discount
import bg.taxfiller.jurisdictions.bg.model.Income
import bg.taxfiller.jurisdictions.bg.model.Step
import bg.taxfiller.jurisdictions.bg.model.TaxResult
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
        run.steps += Step("tax.due", run.messages.step("tax.due"), due, run.params.article(rateKey), listOf("base.taxable"), run.incomeRefs)
        val credits = cashlessCredit(due)
        val withheld = Money.round(incomes.sumOf { it.taxWithheld })
        val advance = Money.round(incomes.sumOf { it.advancePaid })
        val afterDeductions = Money.round(due - credits - withheld)
        val result = Money.round(afterDeductions - advance)
        run.steps +=
            Step(
                "tax.result",
                run.messages.step("tax.result"),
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
            afterDeductions = afterDeductions,
            result = result,
            discount = discount(result),
        )
    }

    /** Credit against the tax due for a person who was paid and paid by bank (questionnaire L8), capped. */
    private fun cashlessCredit(due: BigDecimal): BigDecimal {
        if (run.eq("L8", "unsure")) run.warning("relief_answer_unsure", "answer:L8")
        if (!run.eq("L8", "yes")) return Money.zero()
        if (PublicDebts2026.blocks(run, PublicDebts2026.CASHLESS)) return Money.zero()
        val share = Money.round(Money.percentOf(due, run.params.number("credit.cashless.rate")))
        val credit = Money.min(Money.min(share, run.params.number("credit.cashless.cap")), due)
        run.steps +=
            Step(
                "credit.cashless",
                run.messages.step("credit.cashless"),
                Money.round(credit),
                run.params.article("credit.cashless.rate"),
                listOf("tax.due"),
                listOf("answer:L8"),
            )
        return Money.round(credit)
    }

    /**
     * The discount (чл. 53, ал. 6) is `discount.rate` of the whole tax to pay (form Part IV row 9, the result when
     * positive), capped. It is offered when there is something to pay and no public debt; filing
     * electronically and paying in time is the person's part. `toPayAfter` is row 11 before whole-unit rounding.
     * A pack released after its discount deadline (BG/2025, CY20: only late returns) says so with the optional
     * reference `discount.closed`, and no discount is offered.
     */
    private fun discount(result: BigDecimal): Discount {
        val none = Discount(false, Money.zero(), result.max(Money.zero()))
        if (result.signum() <= 0 || !run.eq("S4", "no") || run.params.has(DISCOUNT_CLOSED)) return none
        val share = Money.round(Money.percentOf(result, run.params.number("discount.rate")))
        val amount = Money.round(Money.min(share, run.params.number("discount.cap")))
        run.steps +=
            Step(
                "discount",
                run.messages.step("discount"),
                amount,
                run.params.article("discount.rate"),
                listOf("tax.result"),
                listOf("answer:S4"),
            )
        return Discount(true, amount, result - amount)
    }

    private companion object {
        /** Optional reference: the discount deadline of the pack's year has passed for every return the pack serves. */
        const val DISCOUNT_CLOSED = "discount.closed"
    }
}
