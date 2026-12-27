package bg.taxfiller.engine.rules.corporate

import bg.taxfiller.engine.model.Amounts
import bg.taxfiller.engine.model.CorporateAdvancesMade
import bg.taxfiller.engine.model.CorporateForecastInterest
import bg.taxfiller.engine.model.CorporateInstalments
import java.math.BigDecimal
import java.math.MathContext
import java.time.LocalDate
import java.time.temporal.ChronoUnit

/** Interest for a forecast that was too low (TX13): shared by the yearly return and the check of the forecast in autumn. */
class CorporateForecasts(
    private val pack: CorporatePack,
) {
    /** The sum that bears interest; 0.00 when the declared instalments were enough. */
    fun base(
        kind: CorporateInstalments,
        yearlyTax: BigDecimal,
        declared: BigDecimal,
    ): BigDecimal {
        val rule = pack.instalment(kind).underForecast ?: return Amounts.NONE
        val base = Amounts.percentOf(yearlyTax, rule.taxPercent) - Amounts.percentOf(declared, rule.declaredPercent)
        return Amounts.round(base.max(BigDecimal.ZERO))
    }

    /** Null when no interest is owed: enough was declared, or a new company made its instalments by choice. */
    fun interest(
        advances: CorporateAdvancesMade,
        yearlyTax: BigDecimal,
    ): CorporateForecastInterest? {
        val base = if (advances.voluntary) Amounts.NONE else base(advances.kind, yearlyTax, advances.declared)
        if (base.signum() == 0) return null
        val rule = pack.parts.advances.interest
        val from = LocalDate.parse("${pack.main.taxYear}-${rule.from}")
        val to = LocalDate.parse("${pack.main.taxYear}-${rule.to}")
        val days = ChronoUnit.DAYS.between(from, to).toInt() + 1
        val percent = advances.yearlyInterestPercent
        return CorporateForecastInterest(
            base = base,
            from = from,
            to = to,
            days = days,
            percent = percent?.let(Amounts::percentText),
            amount =
                percent?.let {
                    val whole = Amounts.percentOf(base, it).multiply(BigDecimal(days))
                    Amounts.round(whole.divide(BigDecimal(rule.daysInYear), MathContext.DECIMAL64))
                },
            explanation = rule.explanation,
            legalRef = rule.legalRef,
        )
    }
}
