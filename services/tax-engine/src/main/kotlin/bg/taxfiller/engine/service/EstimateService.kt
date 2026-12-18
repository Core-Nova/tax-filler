package bg.taxfiller.engine.service

import bg.taxfiller.engine.dto.EstimateResponse
import bg.taxfiller.engine.model.Amounts
import bg.taxfiller.engine.model.EstimateInput
import bg.taxfiller.engine.rules.Adapters
import bg.taxfiller.engine.rules.PackPaths
import bg.taxfiller.engine.rules.RulePacks
import bg.taxfiller.jurisdiction.EstimateRequest
import bg.taxfiller.web.ProblemException
import org.springframework.http.HttpStatus
import org.springframework.stereotype.Service
import java.math.BigDecimal

/**
 * The anonymous quick estimate: the jurisdiction's adapter builds a synthetic case from a few numbers, its calculator
 * runs it, and a band (the pack parameter `estimate.band_percent`) is put around the result. Nothing is stored, nothing
 * is logged, and the amounts are never echoed in an error.
 */
@Service
class EstimateService(
    private val adapters: Adapters,
    private val computations: ComputationService,
    private val packs: RulePacks,
) {
    fun estimate(input: EstimateInput): EstimateResponse {
        val year = input.taxYear ?: throw ProblemException(HttpStatus.BAD_REQUEST, "tax_year_required", "A tax year is required")
        val key = packs.key(input.country ?: PackPaths.DEFAULT_COUNTRY, year)
        val served = adapters.calculator(key)
        check(input)
        val case = served.calculator.estimate(served.pack, request(input))
        val computation = computations.calculate(key, case).computation
        val band = served.calculator.parameter(served.pack, BAND, null) ?: error("pack $key has no $BAND")
        val percent = band.value ?: error("parameter $BAND has no value")
        val bandAmount = Amounts.percentOf(computation.summary.taxDue, percent)
        val result = computation.summary.balance
        val provisional = if (band.provisional) listOf(band.key) else emptyList()
        return EstimateResponse(
            currency = computation.currency.currencyCode,
            result = result,
            low = Amounts.round(result - bandAmount),
            high = Amounts.round(result + bandAmount),
            verify = (computation.verify + provisional).distinct().sorted(),
        )
    }

    /** The checked input in neutral terms: amounts by field name (only those given) and the count of children. */
    private fun request(input: EstimateInput): EstimateRequest =
        EstimateRequest(
            amounts = input.moneyFields().mapNotNull { (field, value) -> value?.let { field to BigDecimal(it) } }.toMap(),
            counts = listOfNotNull(input.children?.let { CHILDREN to it }).toMap(),
        )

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
        private const val CHILDREN = "children"
        private const val MAX_CHILDREN = 20
        private val AMOUNT = Regex("^[0-9]{1,9}([.][0-9]{1,2})?$")
    }
}
