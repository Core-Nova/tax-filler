package bg.taxfiller.submission.client

import bg.taxfiller.jurisdiction.ChannelOffer
import bg.taxfiller.jurisdiction.CountryCode
import bg.taxfiller.jurisdiction.JurisdictionConfigurationException
import bg.taxfiller.jurisdiction.JurisdictionKey
import bg.taxfiller.jurisdiction.JurisdictionNotSupportedException
import bg.taxfiller.jurisdiction.JurisdictionRegistry
import bg.taxfiller.submission.model.Preparation
import com.fasterxml.jackson.core.type.TypeReference
import com.fasterxml.jackson.databind.ObjectMapper
import org.slf4j.LoggerFactory

/**
 * Asks the [FilingChannelRules][bg.taxfiller.jurisdiction.FilingChannelRules] of the preparation's jurisdiction, with
 * that jurisdiction's pack ([PackSource]). A preparation does not record its country yet, so it is [country]
 * (configuration), as for printing. A jurisdiction no adapter or pack serves gets [FALLBACK], electronic filing only
 * with no reason: a response must still name a channel, and it must never offer paper or post that the law may forbid.
 */
class RegistryChannelOfferSource(
    private val registry: JurisdictionRegistry,
    private val packs: PackSource,
    private val country: CountryCode,
) : ChannelOfferSource {
    override fun offerFor(preparation: Preparation): ChannelOffer {
        val key = JurisdictionKey(country, preparation.taxYear)
        return try {
            registry.filingChannels(key).offer(packs.current(key), computation(preparation))
        } catch (e: JurisdictionNotSupportedException) {
            fallback(key, e)
        } catch (e: JurisdictionConfigurationException) {
            fallback(key, e)
        } catch (e: IllegalArgumentException) {
            fallback(key, e)
        }
    }

    private fun computation(preparation: Preparation): Map<String, Any?> {
        val node = preparation.snapshot["computation"]
        return if (node != null && node.isObject) MAPPER.convertValue(node, MAP_TYPE) else emptyMap()
    }

    private fun fallback(
        key: JurisdictionKey,
        e: Exception,
    ): ChannelOffer {
        log.warn("no filing channel rules for {}: {}; offering electronic filing only", key, e.javaClass.simpleName)
        return FALLBACK
    }

    /** The offer when no adapter answers. */
    companion object {
        val FALLBACK = ChannelOffer(listOf(ChannelOffer.ELECTRONIC), null)
        private val MAPPER = ObjectMapper()
        private val MAP_TYPE = object : TypeReference<Map<String, Any?>>() {}
        private val log = LoggerFactory.getLogger(RegistryChannelOfferSource::class.java)
    }
}
