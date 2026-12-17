package bg.taxfiller.common

/**
 * Which currency the money of a year is in, for services that keep a firm's own money (fees, extra work, invoices).
 * The calendar is configuration of the deployment's country, written from its rule packs' `pack.yaml` currencies
 * (CY06); no code decides a currency. [since] maps the first year a currency applies to its ISO 4217 code, so
 * `{1999: BGN, 2026: EUR}` reads "BGN up to 2025, EUR from 2026". A year before the first entry has no currency.
 */
class CurrencyCalendar(
    since: Map<Int, String>,
) {
    private val entries = since.toSortedMap()

    init {
        require(entries.isNotEmpty()) { "a currency calendar needs at least one entry" }
        entries.values.forEach { require(ISO_4217.matches(it)) { "not an ISO 4217 code: '$it'" } }
    }

    /** The currency of [year], or null when the year is before the first entry. */
    fun currencyOf(year: Int): String? = entries.headMap(year + 1).takeIf { it.isNotEmpty() }?.let { it[it.lastKey()] }

    private companion object {
        val ISO_4217 = Regex("[A-Z]{3}")
    }
}
