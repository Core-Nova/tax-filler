package bg.taxfiller.engine.rules.corporate

import bg.taxfiller.engine.model.Amounts
import bg.taxfiller.engine.model.CorporatePayment
import bg.taxfiller.engine.model.CorporatePaymentTax
import bg.taxfiller.engine.model.CorporateWithholdingComputed
import bg.taxfiller.engine.model.CorporateWithholdingInput
import bg.taxfiller.engine.model.CorporateWithholdingPeriod
import bg.taxfiller.engine.model.RuleDueDate
import bg.taxfiller.engine.model.RuleFinding
import bg.taxfiller.engine.rules.DueDates
import java.math.BigDecimal
import java.time.LocalDate

/**
 * Dividends and income of foreign persons (TX13): the rate of the kind of payment, or a lower treaty rate the caller gives with proof of
 * residence. The quarter is that of the decision or the accrual, paid out or not.
 */
class CorporateWithholdingCalculator(
    private val pack: CorporatePack,
    private val dates: DueDates,
) {
    private val rules = pack.parts.withholding

    fun compute(input: CorporateWithholdingInput): CorporateWithholdingComputed {
        val payments = input.payments.map(::payment)
        val amount = payments.fold(Amounts.NONE) { sum, p -> sum + p.amount }
        val tax = payments.fold(Amounts.NONE) { sum, p -> sum + p.tax }
        return CorporateWithholdingComputed(
            payments = payments,
            periods = periods(payments),
            yearly = yearly(input),
            amount = amount,
            tax = tax,
            net = amount - tax,
            findings = distribution(input) + input.payments.flatMap(::findings),
            topics = setOf(CorporateTopics.WITHHOLDING),
        )
    }

    private fun payment(payment: CorporatePayment): CorporatePaymentTax {
        val def = def(payment)
        val treaty = treatyApplies(payment, def)
        val percent = if (treaty) requireNotNull(payment.treatyPercent) else def.percent
        val tax = Amounts.round(Amounts.percentOf(payment.amount, percent))
        return CorporatePaymentTax(
            ref = payment.ref,
            kind = def.kind,
            name = def.name,
            period = quarter(payment.date),
            amount = payment.amount,
            percent = Amounts.percentText(percent),
            treatyApplied = treaty,
            tax = tax,
            net = payment.amount - tax,
            explanation = if (treaty) rules.treatyExplanation else def.explanation,
            legalRef = if (treaty) rules.treatyLegalRef else def.legalRef,
        )
    }

    private fun def(payment: CorporatePayment): CorporatePaymentDef = requireNotNull(pack.payment(payment.kind))

    private fun treatyApplies(
        payment: CorporatePayment,
        def: CorporatePaymentDef,
    ): Boolean = def.treaty && payment.residenceProof && payment.treatyPercent?.let { it < def.percent } == true

    private fun quarter(date: LocalDate): String = "${date.year}-Q${(date.monthValue - 1) / MONTHS_PER_QUARTER + 1}"

    private fun periods(payments: List<CorporatePaymentTax>): List<CorporateWithholdingPeriod> =
        payments.groupBy { it.period }.toSortedMap().map { (period, own) ->
            val keys = own.flatMap { requireNotNull(pack.payment(it.kind)).deadlines }.distinct()
            CorporateWithholdingPeriod(period, own.fold(Amounts.NONE) { sum, p -> sum + p.tax }, keys.mapNotNull { dates.of(it, period) })
        }

    /** A treaty applied without a request to the tax authority is declared once a year. */
    private fun yearly(input: CorporateWithholdingInput): List<RuleDueDate> {
        val applied = input.payments.any { treatyApplies(it, def(it)) && total(it) <= rules.treatyRequestAbove }
        return if (applied) rules.treatyDeadlines.flatMap(dates::of) else emptyList()
    }

    /** What must be there before profit is distributed; asked once for all dividends. */
    private fun distribution(input: CorporateWithholdingInput): List<RuleFinding> {
        val dividends = input.payments.filter { def(it).dividend }.fold(Amounts.NONE) { sum, p -> sum + p.amount }
        val facts = input.distribution
        val codes =
            when {
                dividends.signum() == 0 -> emptyList()
                facts == null -> listOf(CorporateRules.DISTRIBUTION_MISSING)
                else ->
                    listOfNotNull(
                        CorporateRules.STATEMENTS_NOT_ADOPTED.takeIf { !facts.statementsAdopted },
                        CorporateRules.DECISION_NOT_MINUTED.takeIf { !facts.decisionMinuted },
                        CorporateRules.PROFIT_TOO_LOW.takeIf { facts.distributableProfit < dividends },
                    )
            }
        return codes.map { pack.book.finding(it, field = "distribution") }
    }

    private fun findings(payment: CorporatePayment): List<RuleFinding> {
        val def = def(payment)
        val rate = payment.treatyPercent
        val applies = treatyApplies(payment, def)
        val codes =
            listOf(
                CorporateRules.PAYMENT_CONDITIONS to def.conditions,
                CorporateRules.TREATY_NOT_APPLICABLE to (rate != null && !def.treaty),
                CorporateRules.TREATY_NOT_LOWER to (def.treaty && rate != null && rate >= def.percent),
                CorporateRules.TREATY_NO_PROOF to (def.treaty && rate != null && rate < def.percent && !payment.residenceProof),
                CorporateRules.TREATY_TOTAL_MISSING to (applies && payment.yearTotal == null),
                CorporateRules.TREATY_REQUEST to (applies && total(payment) > rules.treatyRequestAbove),
            )
        return codes.filter { it.second }.map { pack.book.finding(it.first, payment.ref) }
    }

    private fun total(payment: CorporatePayment): BigDecimal = payment.amount.max(payment.yearTotal ?: Amounts.NONE)

    private companion object {
        const val MONTHS_PER_QUARTER = 3
    }
}
