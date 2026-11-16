package bg.taxfiller.engine.rules

import bg.taxfiller.engine.model.CaseInput
import bg.taxfiller.engine.model.Computation
import bg.taxfiller.engine.model.EstimateInput
import bg.taxfiller.engine.model.Missing
import bg.taxfiller.web.NotFoundException

/** What one run produced: the computation, and the details it could not find (feeds `missing`). */
data class Calculation(
    val computation: Computation,
    val missingDetails: List<Missing>,
)

/**
 * The computation of one tax year. A pure function of the input and the year's parameters:
 * no clock, no state. Answers in the input are already the effective ones (see Interview.effective).
 */
interface TaxYearCalculator {
    val taxYear: Int

    fun calculate(input: CaseInput): Calculation

    /** The synthetic case of an anonymous quick estimate: the year's own questions answered from the few numbers given. */
    fun estimateCase(input: EstimateInput): CaseInput

    /** A fresh reader of the year's parameters, for numbers a service needs (the estimate band). */
    fun parameterReader(): ParameterReader
}

/** Finds the calculator of a tax year; a year without one is a clean 404. */
class CalculatorRegistry(
    calculators: List<TaxYearCalculator>,
) {
    private val byYear = calculators.associateBy { it.taxYear }

    init {
        require(byYear.size == calculators.size) { "two calculators for one tax year" }
    }

    fun forYear(taxYear: Int): TaxYearCalculator = byYear[taxYear] ?: throw NotFoundException("year_not_supported")
}
