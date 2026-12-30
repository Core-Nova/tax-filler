package bg.taxfiller.engine.rules.payroll

import bg.taxfiller.engine.model.Amounts
import bg.taxfiller.engine.model.CivilContractComputed
import bg.taxfiller.engine.model.CivilContractInput
import bg.taxfiller.engine.model.CivilInsurance
import bg.taxfiller.engine.model.PayrollContribution
import bg.taxfiller.engine.model.PayrollFinding
import bg.taxfiller.engine.model.PayrollTax
import java.math.BigDecimal
import java.time.YearMonth

/** A payment without an employment contract (TX11): statutory expenses, contributions on the rest, advance tax, what is paid out. */
class CivilContractCalculator(
    private val pack: PayrollPack,
) {
    private val rates = PayrollRates(pack)
    private val rules = pack.main.rules

    fun compute(input: CivilContractInput): CivilContractComputed {
        val month = YearMonth.parse(input.period)
        val kind = requireNotNull(pack.civilKind(input.kind))
        val expenses = Amounts.round(Amounts.percentOf(input.amount, kind.expensePercent))
        val base = input.amount - expenses
        val period = pack.period(month)
        val capLeft = (period.cap - input.earlierInsurable).max(Amounts.NONE)
        val insurance = insurance(input, base, period, capLeft)
        val insurable = if (insurance == CivilInsurance.INSURED) base.min(capLeft) else Amounts.NONE
        val contributions = if (insurable.signum() == 0) emptyList() else contributions(input, month, insurable)
        val own = contributions.sumOf { it.employee }.setScale(Amounts.SCALE)
        val payer = contributions.sumOf { it.employer }.setScale(Amounts.SCALE)
        val tax = tax(input, month, base, own)
        return CivilContractComputed(
            income = input.amount,
            expensePercent = PayrollRates.percentText(kind.expensePercent),
            expenses = expenses,
            base = base,
            insurance = insurance,
            insurable = insurable,
            contributions = contributions,
            tax = tax,
            employeeContributions = own,
            payerContributions = payer,
            paidOut = input.amount - own - tax.withheld,
            payerCost = input.amount + payer,
            findings = findings(input, tax),
        )
    }

    /** With reduced working capacity advance tax starts only above a yearly income this one payment does not show. */
    private fun findings(
        input: CivilContractInput,
        tax: PayrollTax,
    ): List<PayrollFinding> =
        if (input.reducedCapacity && tax.withheld.signum() > 0) listOf(pack.finding(REDUCED_CAPACITY)) else emptyList()

    private fun insurance(
        input: CivilContractInput,
        base: BigDecimal,
        period: PayrollPeriodDef,
        capLeft: BigDecimal,
    ): CivilInsurance =
        when {
            input.selfInsured -> CivilInsurance.SELF_INSURED
            !input.insuredElsewhere && base < period.minimumWage -> CivilInsurance.BELOW_MINIMUM_WAGE
            capLeft.signum() == 0 -> CivilInsurance.CAP_REACHED
            else -> CivilInsurance.INSURED
        }

    /** A pensioner owes only health insurance, unless they chose to be insured for a pension. */
    private fun contributions(
        input: CivilContractInput,
        month: YearMonth,
        insurable: BigDecimal,
    ): List<PayrollContribution> =
        rates
            .of(month, PayrollRateKey(PayrollGroup.CIVIL, input.birthGroup))
            .filter { it.kind == ContributionKind.HEALTH || !input.pensioner || input.pensionByChoice }
            .map { rates.contribution(it, insurable) }

    private fun tax(
        input: CivilContractInput,
        month: YearMonth,
        base: BigDecimal,
        own: BigDecimal,
    ): PayrollTax {
        val def = pack.line(PayrollLines.CIVIL_TAX)
        val taxBase = (base - own).max(Amounts.NONE)
        val amount = Amounts.round(Amounts.percentOf(taxBase, rules.taxPercent))
        val withheld = !input.selfInsured && (month.monthValue < rules.noWithholdingFromMonth || input.withholdInFourthQuarter)
        return PayrollTax(
            taxable = base,
            contributions = own,
            relief = Amounts.NONE,
            base = taxBase,
            percent = PayrollRates.percentText(rules.taxPercent),
            amount = amount,
            withheld = if (withheld) amount else Amounts.NONE,
            explanation = def.explanation,
            legalRef = def.legalRef,
        )
    }

    private companion object {
        const val REDUCED_CAPACITY = "civil.reduced_capacity"
    }
}
