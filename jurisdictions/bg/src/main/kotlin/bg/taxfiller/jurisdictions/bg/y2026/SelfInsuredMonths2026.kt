package bg.taxfiller.jurisdictions.bg.y2026

import bg.taxfiller.jurisdictions.bg.model.EqualisationMonth
import java.math.BigDecimal
import java.time.LocalDate
import java.time.Month

/**
 * The months a person insured themselves in, each with its own minimum and maximum insurable income and the income the
 * advance contributions were paid on (L3-08): how many (F7), which (F7A, or the older detail `selfinsured.months`; else the
 * first ones of the year with a warning), and on what (F6A "minimum": each month's minimum; else the one amount F6).
 */
internal class SelfInsuredMonths2026(
    private val run: Run2026,
) {
    /** The months, or null when the amount or the count is missing or not valid (an issue says which). */
    fun read(): List<EqualisationMonth>? {
        val onMinimum = run.eq(ON_MINIMUM, "minimum")
        val amount = if (onMinimum) null else run.amountAnswer("F6")
        val count = monthCount()
        val amountMissing = !onMinimum && amount == null
        if (amountMissing) run.error("answer_missing", "answer:F6")
        if (amountMissing || count == null) return null
        return numbers(count).map { month(it, amount) }
    }

    /** What the months were read from, for the provenance of the balance. */
    fun refs(): List<String> =
        listOf(if (run.eq(ON_MINIMUM, "minimum")) "answer:$ON_MINIMUM" else "answer:F6", "answer:F7") +
            listOf("answer:$WHICH").filter { run.answer(WHICH) != null }

    /** One month; [amount] null means the contributions were paid on the month's own minimum. */
    private fun month(
        number: Int,
        amount: BigDecimal?,
    ): EqualisationMonth {
        val date = LocalDate.of(run.taxYear, number, 1)
        val minimum = run.params.number("selfinsured.income.min", date)
        return EqualisationMonth(number, minimum, run.params.number("selfinsured.income.max", date), amount ?: minimum)
    }

    /** The number of months the person paid contributions (F7), or null with an issue when it is missing or not a month count. */
    private fun monthCount(): Int? {
        val raw = run.answer("F7")
        if (raw == null) {
            run.error("answer_missing", "answer:F7")
            return null
        }
        val value =
            raw
                .toString()
                .toBigDecimalOrNull()
                ?.takeIf { it.stripTrailingZeros().scale() <= 0 }
                ?.toInt()
        if (value == null || value !in 1..Month.entries.size) {
            run.error("invalid_amount", "answer:F7")
            return null
        }
        return value
    }

    private fun numbers(count: Int): List<Int> {
        val answered = run.values(WHICH)
        val listed =
            when {
                answered.isNotEmpty() -> parse(answered, count, "answer:$WHICH")
                else -> run.input.details[MONTHS_DETAIL]?.let { parse(it.split(','), count, "detail:$MONTHS_DETAIL") }
            }
        if (listed == null && count < Month.entries.size) run.warning("selfinsured_months_assumed", "answer:F7")
        return listed ?: Month.entries.take(count).map { it.value }
    }

    /** The months of [texts]; null with an error when one is not a month, is repeated, or there are not [count] of them. */
    private fun parse(
        texts: List<String>,
        count: Int,
        ref: String,
    ): List<Int>? {
        val months = texts.map { it.trim().toIntOrNull() }.filterNotNull().filter { it in 1..Month.entries.size }
        val valid = months.size == texts.size && months.toSet().size == count && months.size == count
        if (!valid) run.error("selfinsured_months_invalid", ref)
        return if (valid) months.sorted() else null
    }

    private companion object {
        const val MONTHS_DETAIL = "selfinsured.months"
        const val ON_MINIMUM = "F6A"
        const val WHICH = "F7A"
    }
}
