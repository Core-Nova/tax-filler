package bg.taxfiller.jurisdiction

/**
 * A country as an ISO 3166-1 alpha-2 code in upper case ("BG", "DE", "XT" for the test country). Built only through
 * [of], which refuses anything else, so a [CountryCode] in hand is always well formed.
 */
@JvmInline
value class CountryCode private constructor(
    val value: String,
) {
    override fun toString(): String = value

    /** Parses and checks country codes. */
    companion object {
        private val SHAPE = Regex("[A-Z]{2}")

        /** The code of [raw] after trimming; lower case is accepted and upper-cased. Fails for any other shape. */
        fun of(raw: String): CountryCode {
            val code = raw.trim().uppercase()
            require(SHAPE.matches(code)) { "not an ISO 3166-1 alpha-2 country code" }
            return CountryCode(code)
        }
    }
}

/** A country and a tax year: the part of a jurisdiction pack's key that selects an adapter (the version selects the pack). */
data class JurisdictionKey(
    val country: CountryCode,
    val taxYear: Int,
) {
    override fun toString(): String = "$country/$taxYear"

    /** Builds keys from plain values. */
    companion object {
        /** The key of [country] (an alpha-2 code, see [CountryCode.of]) and [taxYear]. */
        fun of(
            country: String,
            taxYear: Int,
        ): JurisdictionKey = JurisdictionKey(CountryCode.of(country), taxYear)
    }
}
