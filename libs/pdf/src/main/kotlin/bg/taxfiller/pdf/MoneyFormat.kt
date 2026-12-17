package bg.taxfiller.pdf

/**
 * How a country writes amounts on its forms: the [group] separator between thousands, the [decimal] separator, the
 * least number of decimals shown, and the currency [symbols] (ISO 4217 code → symbol; a code not listed prints as the
 * code) before or after the number. Bulgarian forms, for example, write `12 345,50 €`; the country adapter that prints a
 * form owns its style.
 */
data class MoneyStyle(
    val group: String,
    val decimal: String,
    val symbols: Map<String, String>,
    val symbolAfter: Boolean = true,
    val minDecimals: Int = 2,
)

/**
 * Money layout for printing in a [MoneyStyle]. Only formatting: the digits are never rounded or changed, so a value
 * with more decimals than [MoneyStyle.minDecimals] keeps them all.
 */
class MoneyFormat(
    private val style: MoneyStyle,
) {
    /** The symbol of [currency] (an ISO 4217 code) in this style, or the code itself. */
    fun symbol(currency: String): String = style.symbols[currency] ?: currency

    /** [value] (a plain decimal such as `-1234.5`) with its currency; anything that is not a plain decimal as it came. */
    fun format(
        value: String,
        currency: String,
    ): String {
        if (!DECIMAL.matches(value)) return value
        val sign = if (value.startsWith("-")) "-" else ""
        val digits = value.removePrefix("-")
        val whole = digits.substringBefore('.')
        val fraction = digits.substringAfter('.', "").padEnd(style.minDecimals, '0')
        val grouped =
            whole
                .reversed()
                .chunked(GROUP)
                .joinToString(style.group.reversed())
                .reversed()
        val number = if (fraction.isEmpty()) "$sign$grouped" else "$sign$grouped${style.decimal}$fraction"
        return if (style.symbolAfter) "$number ${symbol(currency)}" else "${symbol(currency)} $number"
    }

    private companion object {
        val DECIMAL = Regex("^-?[0-9]+(\\.[0-9]+)?$")
        const val GROUP = 3
    }
}
