package bg.taxfiller.engine.rules.corporate

import bg.taxfiller.engine.model.Amounts
import bg.taxfiller.engine.model.CorporateAdvancesComputed
import bg.taxfiller.engine.model.CorporateAdvancesInput
import bg.taxfiller.engine.model.CorporateForecastReview
import bg.taxfiller.engine.model.CorporateInstalment
import bg.taxfiller.engine.model.CorporateInstalments
import bg.taxfiller.engine.model.RuleFinding
import bg.taxfiller.engine.rules.DueDates
import bg.taxfiller.jurisdiction.LocalText
import java.math.BigDecimal
import java.math.MathContext

/** Who makes advance instalments, how much and when, and whether the forecast still holds (TX13). */
class CorporateAdvancesCalculator(
    private val pack: CorporatePack,
    private val dates: DueDates,
) {
    private val rules = pack.parts.advances

    fun compute(input: CorporateAdvancesInput): CorporateAdvancesComputed {
        val entity = requireNotNull(pack.entity(input.entityKind))
        val duty = duty(input)
        val yearly = tax(input.forecastProfit, entity)
        val def = duty.kind?.let(pack::instalment)
        val instalments = if (def == null) emptyList() else instalments(def, yearly)
        val total = instalments.fold(Amounts.NONE) { sum, i -> sum + i.amount }
        val review = input.expectedProfit?.takeIf { instalments.isNotEmpty() }?.let { review(it, entity, total, duty) }
        val findings =
            listOfNotNull(
                finding(CorporateRules.ADVANCE_SALES_MISSING, "netSalesTwoYearsBefore").takeIf { duty.kind == null },
                finding(CorporateRules.ADVANCE_NOT_VOLUNTARY, "voluntary").takeIf { input.voluntary && !isNew(input) },
                finding(CorporateRules.ADVANCE_FORECAST_LOW, "forecastProfit").takeIf { review?.changeAdvised == true },
            )
        return CorporateAdvancesComputed(
            kind = duty.kind,
            reason = duty.reason,
            legalRef = duty.legalRef,
            taxPercent = Amounts.percentText(entity.taxPercent),
            forecastTax = yearly,
            total = total,
            declaration = dates.of(rules.declaration).firstOrNull()?.takeIf { instalments.isNotEmpty() },
            instalments = instalments,
            review = review,
            findings = findings,
            topics = setOf(CorporateTopics.ADVANCES, input.entityKind),
        )
    }

    private data class Duty(
        val kind: CorporateInstalments?,
        val reason: LocalText?,
        val legalRef: String?,
        val voluntary: Boolean = false,
    )

    private fun duty(input: CorporateAdvancesInput): Duty {
        val sales = input.netSalesTwoYearsBefore
        return when {
            isNew(input) && input.voluntary ->
                Duty(CorporateInstalments.QUARTERLY, rules.voluntary, rules.newCompanyLegalRef, voluntary = true)
            isNew(input) -> Duty(CorporateInstalments.NONE, rules.newCompany, rules.newCompanyLegalRef)
            sales == null -> Duty(null, null, null)
            else ->
                rules.instalments.last { sales > it.netSalesAbove || it.netSalesAbove.signum() == 0 }.let {
                    Duty(
                        it.kind,
                        it.name,
                        it.legalRef,
                    )
                }
        }
    }

    /** Founded this year or in one of the years before it that the act names; a reorganised company is not new. */
    private fun isNew(input: CorporateAdvancesInput): Boolean =
        !input.reorganised && input.foundedYear?.let { it > pack.main.taxYear - rules.newCompanyYears } == true

    private fun instalments(
        def: CorporateInstalmentDef,
        yearlyTax: BigDecimal,
    ): List<CorporateInstalment> {
        if (def.kind == CorporateInstalments.NONE) return emptyList()
        val amount = Amounts.round(yearlyTax.divide(BigDecimal(def.parts), MathContext.DECIMAL64))
        return def.deadlines.flatMap(dates::of).map { CorporateInstalment(it.period, amount, it) }
    }

    private fun review(
        expected: BigDecimal,
        entity: CorporateEntityDef,
        declared: BigDecimal,
        duty: Duty,
    ): CorporateForecastReview {
        val tax = tax(expected, entity)
        val base = if (duty.voluntary) Amounts.NONE else CorporateForecasts(pack).base(requireNotNull(duty.kind), tax, declared)
        return CorporateForecastReview(expected, tax, declared, base, base.signum() > 0, dates.of(rules.change).firstOrNull())
    }

    private fun tax(
        profit: BigDecimal,
        entity: CorporateEntityDef,
    ): BigDecimal = Amounts.round(Amounts.percentOf(profit.max(Amounts.NONE), entity.taxPercent))

    private fun finding(
        code: String,
        field: String,
    ): RuleFinding = pack.book.finding(code, field = field)
}
