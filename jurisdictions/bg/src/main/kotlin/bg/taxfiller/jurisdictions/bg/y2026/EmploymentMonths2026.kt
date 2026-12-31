package bg.taxfiller.jurisdictions.bg.y2026

import java.math.BigDecimal

/**
 * The insurable income from employment of each month, as the employer declares it to the NRA (L3-06): which months (F8), and one
 * amount for all of them (F8A "same", F8B) or one per month (F8C1 to F8C12). It is not the taxable income of the certificate.
 */
internal class EmploymentMonths2026(
    private val run: Run2026,
) {
    /** The amount by month number; null when the months or one of their amounts are not given. */
    fun read(): Map<Int, BigDecimal>? {
        val given = keys().mapValues { (_, key) -> run.amountAnswer(key) }
        val amounts = given.mapNotNull { (month, amount) -> amount?.let { month to it } }.toMap()
        return amounts.takeIf { it.isNotEmpty() && it.size == given.size }
    }

    /** What the months were read from, for the provenance of the balance. */
    fun refs(): List<String> = (listOf(MONTHS, SAME) + keys().values.distinct()).filter { run.answer(it) != null }.map { "answer:$it" }

    /** The question that gives the amount of each month. */
    private fun keys(): Map<Int, String> {
        val same = run.eq(SAME, "same")
        return run.values(MONTHS).mapNotNull { it.toIntOrNull() }.associateWith { if (same) ONE_AMOUNT else "$MONTH_AMOUNT$it" }
    }

    private companion object {
        const val MONTHS = "F8"
        const val SAME = "F8A"
        const val ONE_AMOUNT = "F8B"
        const val MONTH_AMOUNT = "F8C"
    }
}
