package bg.taxfiller.engine.rules.payroll

import bg.taxfiller.engine.model.Amounts
import bg.taxfiller.engine.model.PayrollComputed
import bg.taxfiller.engine.model.PayrollContract
import bg.taxfiller.engine.model.PayrollContribution
import bg.taxfiller.engine.model.PayrollInput
import bg.taxfiller.engine.model.PayrollInsurable
import bg.taxfiller.engine.model.PayrollInsurableReason
import bg.taxfiller.engine.model.PayrollLine
import bg.taxfiller.engine.model.PayrollTax
import bg.taxfiller.engine.model.PayrollTotals
import java.math.BigDecimal

/** From gross to net for one person and month (TX11): pay, insurable income, contributions, tax, net and the checks P01 to P12. */
class PayrollCalculator(
    private val pack: PayrollPack,
) {
    private val rates = PayrollRates(pack)
    private val rules = pack.main.rules

    fun compute(input: PayrollInput): PayrollComputed {
        val month = PayrollMonth(pack, input)
        val pay = PayrollPay(month)
        val lines = pay.lines()
        val insurable = insurable(month, lines, pay.outsideFloor())
        val contributions = contributions(month, insurable.amount)
        val tax = tax(input, lines, contributions)
        val computed =
            PayrollComputed(
                days = month.days,
                lines = lines,
                insurable = insurable,
                contributions = contributions,
                tax = tax,
                totals = totals(input, lines, contributions, tax),
                findings = emptyList(),
                topics = topics(month, contributions),
            )
        return computed.copy(findings = PayrollChecks(month, pay, computed).findings())
    }

    /** Pay raised to the minimum, social expenses ([outside]) on top of it, and the sum cut to what is left of the cap. */
    private fun insurable(
        month: PayrollMonth,
        lines: List<PayrollLine>,
        outside: BigDecimal,
    ): PayrollInsurable {
        val pay = lines.filter { it.insurable }.sumOf { it.amount }.setScale(Amounts.SCALE)
        val full = fullFloor(month)
        val floor = Amounts.round(month.forDays((full ?: BigDecimal.ZERO).multiply(month.hoursShare), month.days.insured))
        val cap = month.period.cap
        val capLeft = (cap - month.input.earlierInsurable).max(Amounts.NONE)
        val uncut = (pay - outside).max(floor) + outside
        val amount = uncut.min(capLeft)
        val reason =
            when {
                amount.signum() == 0 && pay.signum() == 0 -> PayrollInsurableReason.NONE
                amount < uncut -> PayrollInsurableReason.CAP
                amount > pay -> PayrollInsurableReason.FLOOR
                else -> PayrollInsurableReason.PAY
            }
        return PayrollInsurable(pay, outside, full, floor, cap, capLeft, amount, reason)
    }

    /** The minimum of a full month and full day: the table's, or the minimum wage where no table row applies; null when unknown. */
    private fun fullFloor(month: PayrollMonth): BigDecimal? {
        val contract = month.input.contract
        val kind = pack.insuredKind(contract.insuredKind)
        if (kind?.floor != true || contract.floorRow == pack.tables.noFloorRow) return month.period.minimumWage
        val floor = contract.floorRow?.let { row -> contract.professionGroup?.let { pack.floor(month.month, row, it) } } ?: return null
        return if (contract.disabilityEnterprise) Amounts.round(Amounts.percentOf(floor, rules.disabilityFloorPercent)) else floor
    }

    private fun contributions(
        month: PayrollMonth,
        insurable: BigDecimal,
    ): List<PayrollContribution> {
        val kinds = rates.of(month.month, month.input.contract)
        val health = kinds.firstOrNull { it.kind == ContributionKind.HEALTH } ?: return emptyList()
        val onPay = if (insurable.signum() == 0) emptyList() else kinds.map { rates.contribution(it, insurable) }
        return onPay + withoutPay(month, health.employer)
    }

    /** Health insurance for days without pay, by days of the month; benefit days at [employerPercent], what the employer owes on pay. */
    private fun withoutPay(
        month: PayrollMonth,
        employerPercent: BigDecimal,
    ): List<PayrollContribution> {
        val absence = pack.main.healthAbsence
        val zero = BigDecimal.ZERO
        val whole = month.period.selfInsuredMinimum
        val half = Amounts.percentOf(whole, rules.unpaidHealthBasePercent)
        return listOf(
            Triple(AbsenceHealth.BENEFIT, whole, PayrollRate(ContributionKind.HEALTH_BENEFIT, employerPercent, zero)),
            Triple(AbsenceHealth.UNPAID_EMPLOYEE, half, PayrollRate(ContributionKind.HEALTH_UNPAID, zero, absence.unpaidPercent)),
            Triple(AbsenceHealth.UNPAID_EMPLOYER, half, PayrollRate(ContributionKind.HEALTH_UNPAID, absence.unpaidPercent, zero)),
        ).mapNotNull { (health, base, rate) ->
            val days = month.absences.filter { it.def.health == health && !it.entry.insuredElsewhere }.sumOf { it.entry.days }
            if (days == 0) null else rates.contribution(rate, Amounts.round(month.forDays(base, days)))
        }
    }

    private fun tax(
        input: PayrollInput,
        lines: List<PayrollLine>,
        contributions: List<PayrollContribution>,
    ): PayrollTax {
        val taxable = lines.filter { it.taxable }.sumOf { it.amount }.setScale(Amounts.SCALE)
        val own = contributions.sumOf { it.employee }.setScale(Amounts.SCALE)
        val afterContributions = (taxable - own).max(Amounts.NONE)
        val relief = relief(input, afterContributions)
        val base = afterContributions - relief
        val def = pack.line(PayrollLines.TAX)
        val amount = Amounts.round(Amounts.percentOf(base, rules.taxPercent))
        return PayrollTax(
            taxable,
            own,
            relief,
            base,
            PayrollRates.percentText(rules.taxPercent),
            amount,
            amount,
            def.explanation,
            def.legalRef,
        )
    }

    /** Voluntary contributions kept by the employer: each group up to its share of the monthly tax base. */
    private fun relief(
        input: PayrollInput,
        base: BigDecimal,
    ): BigDecimal {
        val limit = Amounts.round(Amounts.percentOf(base, rules.voluntaryReliefPercent))
        return ReliefGroup.entries
            .sumOf { group ->
                input.deductions
                    .filter { pack.deduction(it.kind)?.relief == group }
                    .sumOf { it.amount }
                    .min(limit)
            }.setScale(Amounts.SCALE)
    }

    private fun totals(
        input: PayrollInput,
        lines: List<PayrollLine>,
        contributions: List<PayrollContribution>,
        tax: PayrollTax,
    ): PayrollTotals {
        val gross = lines.filter { it.paid && it.taxable }.sumOf { it.amount }
        val nonTaxable = lines.filter { it.paid && !it.taxable }.sumOf { it.amount }
        val employer = contributions.sumOf { it.employer }
        val deductions = input.deductions.sumOf { it.amount }
        return PayrollTotals(
            gross = gross,
            nonTaxable = nonTaxable,
            employeeContributions = tax.contributions,
            tax = tax.withheld,
            deductions = deductions,
            net = gross + nonTaxable - tax.contributions - tax.withheld - deductions,
            employerContributions = employer,
            employerCost = lines.sumOf { it.amount } + employer,
        )
    }

    private fun topics(
        month: PayrollMonth,
        contributions: List<PayrollContribution>,
    ): Set<String> {
        val withoutPay = setOf(ContributionKind.HEALTH_BENEFIT.name, ContributionKind.HEALTH_UNPAID.name)
        val row =
            month.input.contract.floorRow
                ?.let(pack::floorRow)
        return setOfNotNull(
            "DECLARED_DAY_OFF".takeIf { pack.daysOff(month.month).any { it.verify } },
            "HEALTH_WITHOUT_PAY".takeIf { contributions.any { it.kind in withoutPay } },
            "EMPLOYER_SICK_PAY".takeIf { month.absentDays { it.pay == AbsencePay.EMPLOYER_SICK } > 0 },
            "SINGLE_FLOOR".takeIf { row?.single != null },
            "REDUCED_CAPACITY".takeIf { month.input.reducedCapacity },
            "STATE_CATEGORY".takeIf { stateCategory(month) },
        )
    }

    /** A civil servant in a labour category with extra pension contributions. */
    private fun stateCategory(month: PayrollMonth): Boolean {
        val contract = month.input.contract
        return pack.insuredKind(contract.insuredKind)?.group == PayrollGroup.STATE && contract.category < PayrollContract.THIRD_CATEGORY
    }
}
