package bg.taxfiller.engine.service

import bg.taxfiller.engine.dto.EstimateResponse
import bg.taxfiller.engine.model.EstimateInput
import bg.taxfiller.engine.rules.CalculatorRegistry
import bg.taxfiller.engine.rules.Money
import bg.taxfiller.web.ProblemException
import org.springframework.http.HttpStatus
import org.springframework.stereotype.Service

/**
 * The anonymous quick estimate: builds a synthetic case from a few numbers, runs the year's own calculator on
 * it and puts a band (a parameter of the year) around the result. Nothing is stored, nothing is logged, and the
 * amounts are never echoed in an error.
 */
@Service
class EstimateService(
    private val calculators: CalculatorRegistry,
    private val computations: ComputationService,
) {
    fun estimate(input: EstimateInput): EstimateResponse {
        val year = input.taxYear ?: throw ProblemException(HttpStatus.BAD_REQUEST, "tax_year_required", "A tax year is required")
        val calculator = calculators.forYear(year)
        check(input)
        val computation = computations.compute(year, calculator.estimateCase(input))
        val params = calculator.parameterReader()
        val band = Money.percentOf(computation.tax.due, params.number(BAND))
        val result = computation.tax.result
        return EstimateResponse(
            currency = computation.currency,
            result = result,
            low = Money.round(result - band),
            high = Money.round(result + band),
            verify = (computation.verify + params.provisionalUsed()).distinct().sorted(),
        )
    }

    /** Amounts are non-negative decimals with at most 2 places; the error names the field, never the value. */
    private fun check(input: EstimateInput) {
        input.moneyFields().forEach { (field, value) ->
            if (value != null && !AMOUNT.matches(value)) throw invalid(field)
        }
        val children = input.children
        if (children != null && children !in 0..MAX_CHILDREN) throw invalid("children")
    }

    private fun invalid(field: String) = ProblemException(HttpStatus.BAD_REQUEST, "invalid_amount", "An amount is not valid", field)

    companion object {
        private const val BAND = "estimate.band_percent"
        private const val MAX_CHILDREN = 20
        private val AMOUNT = Regex("^[0-9]{1,9}([.][0-9]{1,2})?$")
    }
}
