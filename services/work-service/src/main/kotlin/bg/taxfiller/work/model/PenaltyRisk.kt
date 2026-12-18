package bg.taxfiller.work.model

import java.math.BigDecimal
import java.math.RoundingMode
import java.time.LocalDate
import java.time.temporal.ChronoUnit

/**
 * What the rule pack says a late filing of one deadline can cost (AF42): the upper bound of the fine [max] in the pack
 * [currency] (null: the pack gives no amount), the article, and whether it is still `[verify]`. Nothing is made up here.
 */
data class RulePenalty(
    val key: String,
    val legalRef: String,
    val max: BigDecimal?,
    val currency: String,
    val verify: Boolean,
)

/**
 * Risk score of a deadline (AF42): the pack's fine upper bound x closeness x status. Closeness is `1 / (1 + days left)`
 * with the days left counted from [today] and never below zero, so a deadline due today or already past counts in full;
 * the status weight is 0 for a met deadline and 1 for an upcoming or missed one. No tax-year constant is in this code:
 * the amount comes from the pack, copied onto the record when the deadline was generated. [SQL] is the same formula for
 * `sort=risk`; a test keeps the two in step.
 */
object PenaltyRisk {
    private const val SCALE = 4

    /** Fields the generator copies from the pack onto a deadline record. */
    const val MAX = "penaltyMax"
    const val CURRENCY = "penaltyCurrency"
    const val REF = "penaltyRef"
    const val VERIFY = "penaltyVerify"

    fun score(
        penaltyMax: BigDecimal?,
        due: LocalDate,
        status: String,
        today: LocalDate,
    ): BigDecimal {
        if (penaltyMax == null || status == DeadlineKind.MET) return BigDecimal.ZERO.setScale(SCALE)
        val days = ChronoUnit.DAYS.between(today, due).coerceAtLeast(0)
        return penaltyMax.divide(BigDecimal(days + 1), SCALE, RoundingMode.HALF_UP)
    }

    /** The same score in SQL for a record aliased `t` (only deadlines carry `penaltyMax`; any other row scores 0). */
    const val SQL =
        "(case when t.data ->> '$MAX' is null or t.status = 'met' then 0 " +
            "else round(cast(t.data ->> '$MAX' as numeric) / (1 + greatest(0, cast(t.data ->> 'due' as date) - current_date)), $SCALE) end)"
}
