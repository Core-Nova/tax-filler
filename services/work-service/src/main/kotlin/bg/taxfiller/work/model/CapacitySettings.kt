package bg.taxfiller.work.model

import java.math.BigDecimal

/**
 * The weekly working hours a firm set (AF36): [default] for a member without their own (null: the configured default) and
 * [members] by account id. Ids and hours only.
 */
data class CapacitySettings(
    val default: BigDecimal?,
    val members: Map<String, BigDecimal>,
) {
    /** The hours of [member] in a week: their own, else the firm's default, else [fallback]. */
    fun weeklyHours(
        member: String,
        fallback: BigDecimal,
    ): BigDecimal = members[member] ?: default ?: fallback
}
