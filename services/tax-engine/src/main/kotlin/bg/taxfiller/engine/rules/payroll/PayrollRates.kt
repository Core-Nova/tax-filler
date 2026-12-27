package bg.taxfiller.engine.rules.payroll

import bg.taxfiller.engine.model.Amounts
import bg.taxfiller.engine.model.PayrollBirthGroup
import bg.taxfiller.engine.model.PayrollContract
import bg.taxfiller.engine.model.PayrollContribution
import java.math.BigDecimal
import java.time.YearMonth

/** The kinds of the lines that are not contributions. */
object PayrollLines {
    const val BASIC = "BASIC"
    const val SENIORITY = "SENIORITY"
    const val TAX = "TAX"
    const val CIVIL_TAX = "CIVIL_TAX"
    val ALL = listOf(BASIC, SENIORITY, TAX, CIVIL_TAX)
}

/** The rate of one kind of contribution for a person, by payer. */
data class PayrollRate(
    val kind: ContributionKind,
    val employer: BigDecimal,
    val employee: BigDecimal,
)

/** Who a rate is looked up for. */
data class PayrollRateKey(
    val group: PayrollGroup,
    val birthGroup: PayrollBirthGroup,
    val category: Int? = null,
    val insuredKind: String? = null,
    val accidentActivity: String? = null,
)

/** Contribution rates by month and person, and the contributions they make (TX11). */
class PayrollRates(
    private val pack: PayrollPack,
) {
    /** The rates of [contract]; empty when the pack does not compute its kind of insured. */
    fun of(
        month: YearMonth,
        contract: PayrollContract,
    ): List<PayrollRate> {
        val group = pack.insuredKind(contract.insuredKind)?.group ?: return emptyList()
        return of(
            month,
            PayrollRateKey(group, contract.birthGroup, contract.category, contract.insuredKind, contract.accidentActivity),
        )
    }

    /** One rate for each kind: the funds that fit the person, added up. */
    fun of(
        month: YearMonth,
        key: PayrollRateKey,
    ): List<PayrollRate> {
        val funds =
            pack.main.contributions
                .filter { it.inForce("$month") && fits(it, key) }
                .groupBy { it.kind }
                .map { (kind, defs) -> PayrollRate(kind, defs.sumOf { it.employer }, defs.sumOf { it.employee }) }
        val accident =
            key.accidentActivity
                ?.takeIf { key.group in pack.main.accidentGroups }
                ?.let { pack.accidentPercent(month, it) }
                ?.let { PayrollRate(ContributionKind.ACCIDENT, it, BigDecimal.ZERO) }
        return (funds + listOfNotNull(accident)).sortedBy { it.kind }
    }

    private fun fits(
        def: ContributionDef,
        key: PayrollRateKey,
    ): Boolean =
        def.group == key.group &&
            (def.born == null || def.born == key.birthGroup) &&
            (def.categories == null || key.category in def.categories) &&
            (def.insuredKinds == null || key.insuredKind in def.insuredKinds)

    /** The contribution of [rate] on [base]: each payer's amount rounded on its own. */
    fun contribution(
        rate: PayrollRate,
        base: BigDecimal,
    ): PayrollContribution {
        val line = pack.line(rate.kind.name)
        return PayrollContribution(
            kind = rate.kind.name,
            name = line.name,
            base = base,
            employerPercent = percentText(rate.employer),
            employeePercent = percentText(rate.employee),
            employer = Amounts.round(Amounts.percentOf(base, rate.employer)),
            employee = Amounts.round(Amounts.percentOf(base, rate.employee)),
            explanation = line.explanation,
            legalRef = line.legalRef,
        )
    }

    /** How a percentage is written: no zeros at the end. */
    companion object {
        fun percentText(percent: BigDecimal): String = if (percent.signum() == 0) "0" else percent.stripTrailingZeros().toPlainString()
    }
}
