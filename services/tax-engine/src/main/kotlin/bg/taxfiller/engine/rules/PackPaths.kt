package bg.taxfiller.engine.rules

import bg.taxfiller.jurisdiction.JurisdictionKey

/**
 * Where the pack of a jurisdiction lives on the classpath (CY02, keyed by libs/jurisdiction's [JurisdictionKey] since
 * CY04): `rulepacks/<country>/<year>/`. Loaders, the checksum and the start-up validation take the key. The HTTP API
 * names both (`/v1/{country}/{year}/...`, CY05); a year alone (the deprecated `/v1/{year}/...` alias, an estimate
 * without `country`) means [DEFAULT_COUNTRY].
 */
object PackPaths {
    /** The only country with packs today; what a year without a country means (API, events, contracts). */
    const val DEFAULT_COUNTRY = "BG"
    const val ROOT = "rulepacks"

    /** `rulepacks/<CC>/<YYYY>/` inside a resource URL. */
    private val IN_URL = Regex("$ROOT/([A-Z]{2})/(\\d{4})/")

    /** The pack of [year] in the default country. */
    fun of(year: Int): JurisdictionKey = JurisdictionKey.of(DEFAULT_COUNTRY, year)

    /** The key of the pack folder a resource URL points into, or null when it is not in one. */
    fun fromUrl(url: String): JurisdictionKey? = IN_URL.find(url)?.let { JurisdictionKey.of(it.groupValues[1], it.groupValues[2].toInt()) }
}

/** The pack folder on the classpath, without a leading slash: `rulepacks/BG/2026`. */
val JurisdictionKey.dir: String get() = "${PackPaths.ROOT}/$country/$taxYear"

/** Absolute classpath resource name of one pack file: `/rulepacks/BG/2026/questions.yaml`. */
fun JurisdictionKey.file(name: String): String = "/$dir/$name"
