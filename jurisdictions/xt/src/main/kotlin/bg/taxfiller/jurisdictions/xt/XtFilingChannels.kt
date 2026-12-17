package bg.taxfiller.jurisdictions.xt

import bg.taxfiller.jurisdiction.ChannelOffer
import bg.taxfiller.jurisdiction.FilingChannelRules
import bg.taxfiller.jurisdiction.JurisdictionPack
import java.math.BigDecimal

/**
 * The filing channels of an XT return (fictional): electronic or paper, except that a refund (a negative balance) is
 * claimed electronically only. A stored computation without a balance is offered both.
 */
class XtFilingChannels : FilingChannelRules {
    override fun offer(
        pack: JurisdictionPack,
        computation: Map<String, Any?>,
    ): ChannelOffer {
        val balance = computation["balance"]?.toString()?.toBigDecimalOrNull()
        return if (balance != null && balance < BigDecimal.ZERO) {
            ChannelOffer(listOf(ChannelOffer.ELECTRONIC), REFUND_ELECTRONIC_ONLY)
        } else {
            ChannelOffer(listOf(ChannelOffer.ELECTRONIC, PAPER), null)
        }
    }

    /** Channel ids and the restriction code. */
    companion object {
        const val PAPER = "paper"
        const val REFUND_ELECTRONIC_ONLY = "refund_electronic_only"
    }
}
