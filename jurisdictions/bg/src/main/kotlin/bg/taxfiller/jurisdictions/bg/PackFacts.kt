package bg.taxfiller.jurisdictions.bg

import bg.taxfiller.jurisdiction.JurisdictionPack

/**
 * What the Bulgarian calculator takes from a pack's header: the tax year, the version and the currency it stamps on
 * every computation, and the checksum of the pack's files (H02). Money is in [currency], never a currency of code.
 */
data class PackFacts(
    val taxYear: Int,
    val version: String,
    val currency: String,
    val checksum: String?,
) {
    /** Builds facts. */
    companion object {
        /** The facts of [pack]. */
        fun of(pack: JurisdictionPack): PackFacts =
            PackFacts(pack.header.key.taxYear, pack.header.version, pack.header.currency.currencyCode, pack.checksum)
    }
}
