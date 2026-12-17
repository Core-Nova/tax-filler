package bg.taxfiller.submission.client

import bg.taxfiller.jurisdiction.ChannelOffer
import bg.taxfiller.submission.model.Preparation

/**
 * The filing channels offered for a preparation (CY16). The rule belongs to the country adapter
 * (`FilingChannelRules`, asked through the jurisdiction registry); this service keeps no copy of it.
 */
interface ChannelOfferSource {
    /** The offer for [preparation], decided from the computation in its snapshot. Never fails. */
    fun offerFor(preparation: Preparation): ChannelOffer
}
