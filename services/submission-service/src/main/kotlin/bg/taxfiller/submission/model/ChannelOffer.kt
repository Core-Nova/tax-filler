package bg.taxfiller.submission.model

import com.fasterxml.jackson.databind.JsonNode

/**
 * The ways a prepared return may be filed. [electronicOnly] is true, with the [electronicOnlyReason] code, when the
 * law leaves no other way: the form 2001 instructions ("Внимание" 1, чл. 53, ал. 7 ЗДДФЛ) let a self-insured person
 * file electronically only. A client offers exactly [channels]; it must not show paper or post when they are not listed.
 */
data class ChannelOffer(
    val channels: List<String>,
    val electronicOnly: Boolean,
    val electronicOnlyReason: String?,
)

/** The rule that decides the [ChannelOffer] from the computation of a preparation. It reads, never changes, a value. */
object FilingChannelRules {
    const val ELECTRONIC = "electronic"
    const val PAPER = "paper"
    const val POST = "post"
    const val REASON_SELF_INSURED = "self_insured_electronic_only"

    private const val FORM_2004 = "2004"

    /**
     * Self-insured when Part I item 9 says so; also when the computation carries a form 2004 attachment or an
     * equalisation, so a snapshot without `partI` is never offered paper by mistake.
     */
    fun offerFor(computation: JsonNode?): ChannelOffer =
        if (selfInsured(computation)) {
            ChannelOffer(listOf(ELECTRONIC), true, REASON_SELF_INSURED)
        } else {
            ChannelOffer(listOf(ELECTRONIC, PAPER, POST), false, null)
        }

    fun selfInsured(computation: JsonNode?): Boolean {
        if (computation == null) return false
        if (computation.path("partI").path("selfInsured").asBoolean(false)) return true
        if (computation.path("attachments").any { it.path("id").asText() == FORM_2004 }) return true
        return computation.path("equalisation").isObject
    }
}
