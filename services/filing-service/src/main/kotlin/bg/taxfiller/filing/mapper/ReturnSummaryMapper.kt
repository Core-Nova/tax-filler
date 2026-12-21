package bg.taxfiller.filing.mapper

import bg.taxfiller.filing.dto.SummaryIncome
import bg.taxfiller.filing.dto.SummaryRelief
import bg.taxfiller.filing.dto.SummaryResponse
import bg.taxfiller.filing.dto.SummaryResult
import bg.taxfiller.filing.model.LocalTexts
import bg.taxfiller.filing.model.StoredComputation
import bg.taxfiller.filing.model.TaxCase
import com.fasterxml.jackson.databind.JsonNode
import java.math.BigDecimal

/**
 * The plain summary of a stored computation (AF60). Everything comes from the engine's result as it was stored: incomes
 * grouped by the engine's `category` (kind = the category in lower case) with the label of the engine's step
 * `income.<id>`, the gross per kind, `tax.withheld`, the reliefs with an allowed amount and the label of step
 * `relief.<key>`, and the sign of `tax.result`. No year-specific rule lives here: a new category, relief or label comes
 * with the rule pack. Amounts stay decimal strings.
 */
object ReturnSummaryMapper {
    const val TO_PAY = "to_pay"
    const val REFUND = "refund"
    const val NOTHING = "nothing"

    fun toResponse(
        case: TaxCase,
        stored: StoredComputation,
    ): SummaryResponse {
        val result = stored.result
        val steps = stepLabels(result["steps"])
        return SummaryResponse(
            caseId = case.id,
            taxYear = case.taxYear,
            currency = result["currency"]?.asText() ?: case.currency,
            packVersion = stored.rulePackVersion,
            computedAt = stored.computedAt,
            caseVersion = stored.caseVersion,
            current = stored.caseVersion == case.version,
            incomes = incomes(result["incomes"], steps),
            withheld = money(result["tax"]?.get("withheld")).toPlainString(),
            reliefs = reliefs(result["reliefs"], steps),
            result = resultOf(result),
            verify = result["verify"]?.map { it.asText() }.orEmpty(),
            paidOn = case.paidOn,
        )
    }

    /** `to_pay`, `refund` or `nothing` from the sign of `tax.result`, with the amount without its sign. */
    fun resultOf(result: JsonNode): SummaryResult {
        val value = money(result["tax"]?.get("result"))
        val kind =
            when (value.signum()) {
                1 -> TO_PAY
                -1 -> REFUND
                else -> NOTHING
            }
        return SummaryResult(kind, value.abs().toPlainString())
    }

    private fun incomes(
        node: JsonNode?,
        steps: Map<String, Map<String, String>?>,
    ): List<SummaryIncome> {
        val byKind = LinkedHashMap<String, MutableList<JsonNode>>()
        node?.forEach { income -> byKind.getOrPut(income["category"]?.asText() ?: OTHER) { mutableListOf() }.add(income) }
        return byKind.map { (category, list) ->
            val label = list.firstNotNullOfOrNull { steps["income.${it["id"]?.asText()}"] }
            val gross = list.fold(BigDecimal.ZERO) { sum, income -> sum + money(income["gross"]) }
            SummaryIncome(category.lowercase(), label, gross.toPlainString())
        }
    }

    private fun reliefs(
        node: JsonNode?,
        steps: Map<String, Map<String, String>?>,
    ): List<SummaryRelief> =
        node
            ?.filter { money(it["allowed"]).signum() > 0 }
            ?.map { relief ->
                val key = relief["key"].asText()
                SummaryRelief(key, steps["relief.$key"], money(relief["allowed"]).toPlainString())
            }.orEmpty()

    private fun stepLabels(node: JsonNode?): Map<String, Map<String, String>?> =
        node
            ?.filter { it["id"] != null }
            ?.associate { it["id"].asText() to LocalTexts.of(it["label"]) }
            .orEmpty()

    private fun money(node: JsonNode?): BigDecimal =
        node?.takeIf { !it.isNull }?.asText()?.toBigDecimalOrNull() ?: BigDecimal.ZERO.setScale(2)

    private const val OTHER = "OTHER"
}
