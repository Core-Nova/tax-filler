package bg.taxfiller.accounting.service.books

import java.math.BigDecimal
import java.math.RoundingMode

/**
 * Tax with the right to partial credit (ЗДДС чл. 73): the year's coefficient says how much of it is a credit, and the rest is
 * a cost of the company. Rounded per document; the return rounds the sum of the month once, so the two can differ by a cent.
 */
object PartialCredit {
    /** The role of the ledger column in `posting-rules.yaml`; it becomes [CREDIT] and [REST]. */
    const val ROLE = "partial_vat"
    private const val CREDIT = "credit_vat"
    private const val REST = "uncredited_vat"
    private const val CENTS = 2

    /** The roles [ROLE] turns into. */
    val PARTS = setOf(CREDIT, REST)

    fun split(
        sums: Map<String, BigDecimal>,
        coefficient: BigDecimal,
    ): Map<String, BigDecimal> {
        val tax = sums.getValue(ROLE)
        val credit = (tax * coefficient).setScale(CENTS, RoundingMode.HALF_UP)
        return sums - ROLE + mapOf(CREDIT to (sums[CREDIT] ?: BigDecimal.ZERO) + credit, REST to tax - credit)
    }
}
