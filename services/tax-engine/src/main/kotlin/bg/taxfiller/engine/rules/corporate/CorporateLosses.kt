package bg.taxfiller.engine.rules.corporate

import bg.taxfiller.engine.model.Amounts
import bg.taxfiller.engine.model.CorporateDirection
import bg.taxfiller.engine.model.CorporateLossInput
import bg.taxfiller.engine.model.CorporateLossYear
import bg.taxfiller.engine.model.RuleFinding
import java.math.BigDecimal

/** The losses after the year, and the adjustment what was used makes. */
data class CorporateLossResult(
    val losses: List<CorporateLossYear>,
    val used: BigDecimal,
    val part: CorporatePart,
)

/** Losses of earlier years (TX13): the oldest first, inside their years, up to the share of the positive result before them. */
class CorporateLosses(
    private val pack: CorporatePack,
    private val paper: CorporatePaper,
) {
    private val terms = pack.main.losses.thisYear
    private val taxYear = pack.main.taxYear

    fun compute(
        inputs: List<CorporateLossInput>,
        resultBefore: BigDecimal,
    ): CorporateLossResult {
        val cap = Amounts.round(Amounts.percentOf(resultBefore.max(Amounts.NONE), terms.capPercent))
        var free = cap
        val years =
            inputs.sortedBy { it.year }.map { loss ->
                year(loss, free).also { free -= it.used }
            }
        val used = cap - free
        val def = requireNotNull(pack.adjustment(CorporateComputedAdjustments.LOSS))
        val figure = CorporateFigure(used, source = cap, percent = Amounts.percentText(terms.capPercent))
        val lines = if (used.signum() == 0) emptyList() else listOf(paper.adjustment(def, CorporateDirection.DECREASE, figure))
        val topics = if (years.any { it.usableUntil != null }) setOf(CorporateTopics.LOSS_LEFT) else emptySet()
        return CorporateLossResult(years, used, CorporatePart(lines, inputs.flatMap(::findings), topics))
    }

    private fun year(
        loss: CorporateLossInput,
        free: BigDecimal,
    ): CorporateLossYear {
        val open = (loss.amount - loss.used).max(Amounts.NONE)
        val expired = expired(loss)
        val used = if (expired || loss.foreign) Amounts.NONE else open.min(free)
        val left = open - used
        val usable = left.signum() > 0 && !expired && !loss.foreign
        return CorporateLossYear(
            year = loss.year,
            foreign = loss.foreign,
            open = open,
            used = used,
            left = left,
            expired = expired,
            usableUntil = if (usable) loss.year + pack.main.losses.left.years else null,
        )
    }

    private fun expired(loss: CorporateLossInput): Boolean = taxYear - loss.year > terms.years

    private fun findings(loss: CorporateLossInput): List<RuleFinding> {
        val open = loss.amount > loss.used
        val codes =
            listOf(
                CorporateRules.LOSS_OVERDRAWN to (loss.used > loss.amount),
                CorporateRules.LOSS_EXPIRED to (open && expired(loss)),
                CorporateRules.LOSS_FOREIGN to (open && loss.foreign),
            )
        return codes.filter { it.second }.map { pack.book.finding(it.first, "${loss.year}") }
    }
}
