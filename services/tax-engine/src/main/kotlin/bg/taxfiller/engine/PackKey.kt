package bg.taxfiller.engine

/**
 * The key of a rule pack on the classpath (CY02): the country (ISO 3166-1 alpha-2, upper case) and the tax year.
 * A pack's files live in `rulepacks/<country>/<year>/`; loaders, the checksum and the start-up validation all take
 * this key. The HTTP API still names only the year (`/v1/{year}/...`, CY05 adds the country): it means [DEFAULT_COUNTRY].
 */
data class PackKey(
    val country: String,
    val year: Int,
) {
    init {
        require(COUNTRY.matches(country)) { "country must be ISO 3166-1 alpha-2 in upper case: '$country'" }
    }

    /** The pack folder on the classpath, without a leading slash: `rulepacks/BG/2026`. */
    val dir: String get() = "$ROOT/$country/$year"

    /** Absolute classpath resource name of one pack file: `/rulepacks/BG/2026/questions.yaml`. */
    fun file(name: String): String = "/$dir/$name"

    override fun toString(): String = "$country/$year"

    companion object {
        /** The only country with packs today; what a year without a country means (API, events, contracts). */
        const val DEFAULT_COUNTRY = "BG"
        const val ROOT = "rulepacks"
        private val COUNTRY = Regex("[A-Z]{2}")

        /** `rulepacks/<CC>/<YYYY>/` inside a resource URL. */
        private val IN_URL = Regex("$ROOT/([A-Z]{2})/(\\d{4})/")

        /** The pack of [year] in the default country. */
        fun of(year: Int): PackKey = PackKey(DEFAULT_COUNTRY, year)

        /** The key of the pack folder a resource URL points into, or null when it is not in one. */
        fun fromUrl(url: String): PackKey? = IN_URL.find(url)?.let { PackKey(it.groupValues[1], it.groupValues[2].toInt()) }
    }
}
