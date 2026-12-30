package bg.taxfiller.engine.rules.corporate

import bg.taxfiller.engine.model.Amounts
import bg.taxfiller.engine.model.CorporateExpenseTaxInput
import bg.taxfiller.engine.model.CorporateLine
import bg.taxfiller.engine.model.CorporatePersonalUse
import bg.taxfiller.engine.model.CorporateSection
import bg.taxfiller.engine.model.CorporateSocialExpense
import bg.taxfiller.engine.model.CorporateUseMethod
import bg.taxfiller.engine.model.RuleFinding
import bg.taxfiller.jurisdiction.LocalText
import java.math.BigDecimal
import java.math.MathContext

/** The tax on expenses (TX13): representation, benefits in kind, private use of assets. Owed with a loss too. */
class CorporateExpenseTax(
    private val pack: CorporatePack,
) {
    private val rules = pack.parts.expenseTax

    fun compute(input: CorporateExpenseTaxInput): CorporatePart {
        val lines = listOf(representative(input.representative)) + input.social.map { social(it, input.publicDebts) } + uses(input)
        val shown = lines.filter { (it.source ?: Amounts.NONE).signum() > 0 }
        val topics = if (shown.isEmpty()) emptySet() else setOf(CorporateTopics.EXPENSE_TAX)
        return CorporatePart(shown, findings(input), topics)
    }

    private fun representative(amount: BigDecimal): CorporateLine {
        val rate = rules.representative
        return line(REPRESENTATIVE, rate, amount, amount, Text(rules.representativeName, rules.representativeExplanation, rate.legalRef))
    }

    private fun social(
        expense: CorporateSocialExpense,
        publicDebts: Boolean?,
    ): CorporateLine {
        val def = requireNotNull(pack.social(expense.kind))
        val limit = def.freePerPersonMonth?.takeIf { exempt(expense, publicDebts) }
        val free = limit?.multiply(BigDecimal(expense.personMonths)) ?: Amounts.NONE
        val base = (expense.amount - free).max(Amounts.NONE)
        return line(def.kind, rules.social, expense.amount, base, Text(def.name, def.explanation, def.legalRef, expense.ref))
    }

    private fun exempt(
        expense: CorporateSocialExpense,
        publicDebts: Boolean?,
    ): Boolean {
        val def = requireNotNull(pack.social(expense.kind))
        return def.freePerPersonMonth != null && (!def.needsNoDebts || publicDebts == false)
    }

    /** Private use is taxed here only when the company chose so; without the choice it is income of the person. */
    private fun uses(input: CorporateExpenseTaxInput): List<CorporateLine> =
        if (input.taxedByCompany == false) emptyList() else input.personalUse.map(::use)

    private fun use(use: CorporatePersonalUse): CorporateLine {
        val def = requireNotNull(pack.use(use.kind))
        val base =
            if (use.method == CorporateUseMethod.UNITS) {
                val share =
                    BigDecimal(
                        requireNotNull(use.privateUnits),
                    ).divide(BigDecimal(requireNotNull(use.totalUnits)), MathContext.DECIMAL64)
                Amounts.round(use.cost.multiply(share))
            } else {
                Amounts.round(Amounts.percentOf(use.cost, requireNotNull(def.flatPercent)))
            }
        return line(def.kind, rules.personalUse, use.cost, base, Text(def.name, def.explanation, def.legalRef, use.ref))
    }

    private data class Text(
        val name: LocalText,
        val explanation: LocalText,
        val legalRef: String,
        val ref: String? = null,
    )

    private fun line(
        key: String,
        rate: CorporateExpenseRate,
        source: BigDecimal,
        base: BigDecimal,
        text: Text,
    ): CorporateLine {
        val total = pack.line(CorporateLines.EXPENSE_TAX)
        return CorporateLine(
            section = CorporateSection.EXPENSE_TAX,
            key = key,
            ref = text.ref,
            formCode = total.formCode,
            formRow = total.formRow,
            name = text.name,
            source = source,
            percent = Amounts.percentText(rate.percent),
            amount = Amounts.round(Amounts.percentOf(base, rate.percent)),
            entered = false,
            difference = null,
            explanation = text.explanation,
            legalRef = "${rate.legalRef}; ${text.legalRef}".takeIf { rate.legalRef != text.legalRef } ?: rate.legalRef,
            verify = false,
        )
    }

    private fun findings(input: CorporateExpenseTaxInput): List<RuleFinding> {
        val needsDebts = input.social.any { it.amount.signum() > 0 && pack.social(it.kind)?.needsNoDebts == true }
        val pooled = input.social.any { it.personMonths > 1 && it.amount.signum() > 0 && exempt(it, input.publicDebts) }
        val used = input.personalUse.any { it.cost.signum() > 0 }
        val codes =
            listOf(
                CorporateRules.EXPENSE_DEBTS_UNKNOWN to (needsDebts && input.publicDebts == null),
                CorporateRules.EXPENSE_POOLED to pooled,
                CorporateRules.EXPENSE_CHOICE_MISSING to (used && input.taxedByCompany == null),
                CorporateRules.EXPENSE_TAXED_AS_INCOME to (used && input.taxedByCompany == false),
            )
        return codes.filter { it.second }.map { pack.book.finding(it.first, field = "expenseTax") }
    }

    private companion object {
        const val REPRESENTATIVE = "REPRESENTATIVE"
    }
}
