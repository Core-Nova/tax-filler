package bg.taxfiller.jurisdictions.bg

import bg.taxfiller.jurisdiction.ChannelOffer
import bg.taxfiller.jurisdiction.FilingChannelRules
import bg.taxfiller.jurisdiction.JurisdictionPack

/**
 * The filing channels of a Bulgarian return: electronic, paper or post, except for a self-insured person, whom the
 * form 2001 instructions ("Внимание" 1, чл. 53, ал. 7 ЗДДФЛ) let file electronically only. Self-insured when Part I
 * item 9 says so, or the computation carries a form 2004 attachment or an equalisation, so a snapshot without `partI`
 * is never offered paper by mistake. The same rule as submission-service's `FilingChannelRules`, which moves here in CY16.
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
        const val ELECTRONIC = "electronic"
        const val PAPER = "paper"
        const val POST = "post"
        const val REASON_SELF_INSURED = "self_insured_electronic_only"
        private const val FORM_2004 = "2004"

        /**
         * Self-insured when Part I item 9 says so, or the computation carries a form 2004 attachment or an equalisation
         * (also printed on the return, CY15).
         */
        internal fun selfInsured(computation: Map<String, Any?>): Boolean {
            val partI = computation["partI"] as? Map<*, *>
            if (partI?.get("selfInsured") == true) return true
            val attachments = computation["attachments"] as? List<*> ?: emptyList<Any?>()
            if (attachments.any { (it as? Map<*, *>)?.get("id")?.toString() == FORM_2004 }) return true
            // the stored computation has an equalisation object; Computation.tree has a list of none or one
            val equalisation = computation["equalisation"]
            return equalisation is Map<*, *> || (equalisation is List<*> && equalisation.isNotEmpty())
        }
    }
}
