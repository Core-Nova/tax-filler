package bg.taxfiller.jurisdictions.bg

import bg.taxfiller.jurisdiction.ChannelOffer
import bg.taxfiller.jurisdiction.FilingChannelRules
import bg.taxfiller.jurisdiction.JurisdictionPack
import java.math.BigInteger

/**
 * The filing channels of a Bulgarian return (CY16: the only copy of this rule; submission-service asks the registry):
 * electronic, paper or post, except for a self-insured person, whom the form 2001 instructions ("Внимание" 1, чл. 53,
 * ал. 7 ЗДДФЛ) let file electronically only. The rule holds no tax-year fact (no date, no threshold), so it serves every
 * BG year; a year that changes it gets its own class here.
 *
 * Self-insured when Part I item 9 says so, or the computation carries a form 2004 attachment or an equalisation, so a
 * snapshot without `partI` is never offered paper by mistake. The computation is the [bg.taxfiller.jurisdiction.Computation.tree]
 * or a stored computation read back from JSON; values are read as leniently as submission-service read its JSON before
 * CY16 (item 9 as `true`, `"true"` or a non-zero whole number; attachments as a list or an object of attachments).
 */
class BgFilingChannels : FilingChannelRules {
    override fun offer(
        pack: JurisdictionPack,
        computation: Map<String, Any?>,
    ): ChannelOffer =
        if (selfInsured(computation)) {
            ChannelOffer(listOf(ELECTRONIC), REASON_SELF_INSURED)
        } else {
            ChannelOffer(listOf(ELECTRONIC, PAPER, POST), null)
        }

    /** Channel ids and the restriction code. */
    companion object {
        const val ELECTRONIC = ChannelOffer.ELECTRONIC
        const val PAPER = "paper"
        const val POST = "post"
        const val REASON_SELF_INSURED = "self_insured_electronic_only"
        private const val FORM_2004 = "2004"

        /** Self-insured when Part I item 9 says so, or the computation carries a form 2004 attachment or an equalisation. */
        internal fun selfInsured(computation: Map<String, Any?>): Boolean {
            val partI = computation["partI"] as? Map<*, *>
            return truthy(partI?.get("selfInsured")) ||
                hasForm2004(computation["attachments"]) ||
                hasEqualisation(computation["equalisation"])
        }

        private fun truthy(value: Any?): Boolean =
            when (value) {
                is Boolean -> value
                is String -> value.trim() == "true"
                is Int -> value != 0
                is Long -> value != 0L
                is BigInteger -> value.signum() != 0
                else -> false
            }

        private fun hasForm2004(attachments: Any?): Boolean {
            val all =
                when (attachments) {
                    is List<*> -> attachments
                    is Map<*, *> -> attachments.values
                    else -> emptyList<Any?>()
                }
            return all.any { (it as? Map<*, *>)?.get("id")?.toString() == FORM_2004 }
        }

        // the stored computation has an equalisation object; Computation.tree has a list of none or one
        private fun hasEqualisation(equalisation: Any?): Boolean =
            equalisation is Map<*, *> || (equalisation is List<*> && equalisation.isNotEmpty())
    }
}
