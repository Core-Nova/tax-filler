package bg.taxfiller.engine.rules.vat

import bg.taxfiller.engine.model.VatOpenCredit
import java.math.BigDecimal
import java.time.YearMonth

/**
 * The VAT to recover of earlier months (ЗДДС чл. 92, ал. 1): it is deducted in the next [VatReturnDef.creditPeriods] returns only (т. 2),
 * what is left with the last of them is asked back (т. 4) together with any other credit of those returns (т. 5), and only a credit after
 * them starts a new run (т. 6). Oldest first throughout.
 */
class VatCredits(
    private val month: VatMonth,
) {
    private val given = month.input.options
    private val limit =
        month.pack.returnDef.creditPeriods
            .toLong()

    /** The open credits by the month they arose in; without them the whole `carriedCredit` counts as of the month before. */
    private val open: List<VatOpenCredit> =
        given.openCredits.filter { it.amount.signum() > 0 }.sortedBy { it.period }.ifEmpty {
            listOf(VatOpenCredit("${month.period.minusMonths(1)}", given.carriedCredit)).filter { it.amount.signum() > 0 }
        }

    /** The carried credit came without the month it arose in, so nothing can say how long it may still be deducted. */
    val monthUnknown: Boolean = given.openCredits.isEmpty() && given.carriedCredit.signum() > 0

    /** All credit of earlier months. */
    val before: BigDecimal = if (given.openCredits.isEmpty()) given.carriedCredit else given.openCredits.map { it.amount }.total()

    /** Credits whose returns have passed: they should have been asked back with the last of them. */
    val expired: List<VatOpenCredit> = expired(open)

    /** What may still be deducted this month. */
    val usable: BigDecimal = (open - expired.toSet()).map { it.amount }.total()

    private fun last(credit: VatOpenCredit): YearMonth = YearMonth.parse(credit.period).plusMonths(limit)

    /** The oldest credit takes those of its own run with it when the run is over. */
    private fun expired(credits: List<VatOpenCredit>): List<VatOpenCredit> {
        val end = credits.firstOrNull()?.let(::last) ?: return emptyList()
        if (end >= month.period) return emptyList()
        val run = credits.takeWhile { YearMonth.parse(it.period) <= end }
        return run + expired(credits.drop(run.size))
    }

    /** What stays open after [covered] was deducted and the month's own [recover] was added. */
    private fun left(
        covered: BigDecimal,
        recover: BigDecimal,
    ): List<VatOpenCredit> {
        val still = take(open - expired.toSet(), covered)
        return still + listOf(VatOpenCredit("${month.period}", recover)).filter { it.amount.signum() > 0 }
    }

    /** What must be asked back with this return because the last month of the oldest credit is this one; empty when nothing must. */
    fun due(
        covered: BigDecimal,
        recover: BigDecimal,
    ): List<VatOpenCredit> = left(covered, recover).takeIf { l -> l.isNotEmpty() && last(l.first()) <= month.period }.orEmpty()

    /** The credits open for the next months, with [refund] taken off. */
    fun after(
        covered: BigDecimal,
        recover: BigDecimal,
        refund: BigDecimal,
    ): List<VatOpenCredit> = take(expired + left(covered, recover), refund)

    /** [credits] without [amount], the oldest first. */
    private fun take(
        credits: List<VatOpenCredit>,
        amount: BigDecimal,
    ): List<VatOpenCredit> =
        credits
            .fold(emptyList<VatOpenCredit>() to amount.max(ZERO)) { (kept, rest), credit ->
                val used = credit.amount.min(rest)
                kept + credit.copy(amount = credit.amount - used) to rest - used
            }.first
            .filter { it.amount.signum() > 0 }
}
