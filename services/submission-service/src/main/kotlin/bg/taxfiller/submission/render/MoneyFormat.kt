package bg.taxfiller.submission.render

/**
 * Bulgarian money layout for printing: a space between thousands, a comma before the decimals, the currency
 * after the number (`12 345,50 €`, `лв.` for BGN). Only formatting: the digits are never rounded or changed.
 */
object MoneyFormat {
    private val DECIMAL = Regex("^-?[0-9]+(\\.[0-9]+)?$")
    private const val GROUP = 3
    private const val MIN_DECIMALS = 2

    fun symbol(currency: String): String =
        when (currency) {
            "EUR" -> "€"
            "BGN" -> "лв."
            else -> currency
        }

    /** A value that is not a plain decimal is returned as it came. */
    fun format(
        value: String,
        currency: String,
    ): String {
        if (!DECIMAL.matches(value)) return value
        val sign = if (value.startsWith("-")) "-" else ""
        val digits = value.removePrefix("-")
        val whole = digits.substringBefore('.')
        val fraction = digits.substringAfter('.', "").padEnd(MIN_DECIMALS, '0')
        val grouped =
            whole
                .reversed()
                .chunked(GROUP)
                .joinToString(" ")
                .reversed()
        return "$sign$grouped,$fraction ${symbol(currency)}"
    }
}
