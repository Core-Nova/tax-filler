package bg.taxfiller.jurisdiction

/**
 * The ways a computed return may be filed. [channels] are channel ids of the pack (for example `electronic`, `paper`,
 * `post`); a client offers exactly these. [restrictionReason] is a stable code when the law narrows the choice for
 * this return, null otherwise.
 */
data class ChannelOffer(
    val channels: List<String>,
    val restrictionReason: String?,
) {
    init {
        require(channels.isNotEmpty()) { "a return must have at least one filing channel" }
    }
}

/**
 * Decides which filing channels a country offers for a computed return. Reads, never changes, the computation.
 */
interface FilingChannelRules {
    /**
     * The offer for a return whose computation is [computation]: the [Computation.tree], or a stored computation read
     * back as nested maps and lists (a snapshot without some values must still get a lawful offer).
     */
    fun offer(
        pack: JurisdictionPack,
        computation: Map<String, Any?>,
    ): ChannelOffer
}
