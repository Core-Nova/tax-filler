package bg.taxfiller.engine.form

import bg.taxfiller.engine.model.Computation
import bg.taxfiller.engine.model.Discount
import bg.taxfiller.engine.model.Income
import bg.taxfiller.engine.model.IncomeCategory
import bg.taxfiller.engine.model.Relief
import bg.taxfiller.engine.model.TaxResult
import java.math.BigDecimal

/**
 * The computation as plain maps and lists, the only thing a form path can read. Fields are listed one
 * by one (no reflection), so a path can reach exactly what is named here and nothing else.
 */
object ComputationTree {
    fun of(c: Computation): Map<String, Any?> =
        mapOf(
            "totalBase" to c.totalBase,
            "taxableBase" to c.taxableBase,
            "incomes" to c.incomes.map { income(it) },
            "reliefs" to c.reliefs.map { relief(it) },
            "tax" to tax(c.tax),
        )

    private fun income(i: Income): Map<String, Any?> =
        mapOf(
            "id" to i.id,
            "category" to i.category.name,
            "appendix" to i.appendix,
            "refs" to i.refs,
            "gross" to i.gross,
            "statutoryExpenses" to i.statutoryExpenses,
            "contributions" to i.contributions,
            "taxable" to i.taxable,
            "taxWithheld" to i.taxWithheld,
            "advancePaid" to i.advancePaid,
        )

    private fun relief(r: Relief): Map<String, Any?> =
        mapOf(
            "key" to r.key,
            "article" to r.article,
            "claimed" to r.claimed,
            "allowed" to r.allowed,
            "alreadyApplied" to r.alreadyApplied,
            "refs" to r.refs,
        )

    private fun tax(t: TaxResult): Map<String, Any?> =
        mapOf(
            "rate" to t.rate,
            "due" to t.due,
            "withheld" to t.withheld,
            "advancePaid" to t.advancePaid,
            "credits" to t.credits,
            "result" to t.result,
            "discount" to mapOf("eligible" to t.discount.eligible, "amount" to t.discount.amount),
        )

    /** Values a filter on a field may name, where the set is closed; other filter values are not checked at load. */
    val closedFilterValues: Map<String, Set<String>> = mapOf("category" to IncomeCategory.entries.map { it.name }.toSet())

    /**
     * A computation with one element in every list (one income per category, one relief), used to check
     * that every path of a form model names fields that exist and money where money is expected.
     */
    fun prototype(): Map<String, Any?> {
        val zero = BigDecimal.ZERO
        val incomes =
            IncomeCategory.entries.map {
                Income("proto-${it.name}", it, "0", listOf("income:proto"), zero, zero, zero, zero, zero, zero)
            }
        val computation =
            Computation(
                taxYear = 0,
                currency = "EUR",
                packVersion = "prototype",
                incomes = incomes,
                totalBase = zero,
                reliefs = listOf(Relief("prototype", "-", zero, zero, zero, listOf("answer:prototype"))),
                taxableBase = zero,
                tax = TaxResult("0", zero, zero, zero, zero, zero, Discount(false, zero)),
                equalisation = null,
                formRows = emptyList(),
                appendices = emptyList(),
                steps = emptyList(),
                issues = emptyList(),
                verify = emptyList(),
            )
        return of(computation)
    }
}
