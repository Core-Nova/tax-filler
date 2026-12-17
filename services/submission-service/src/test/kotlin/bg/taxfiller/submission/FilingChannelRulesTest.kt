package bg.taxfiller.submission

import bg.taxfiller.jurisdiction.ChannelOffer
import bg.taxfiller.jurisdiction.CountryCode
import bg.taxfiller.jurisdiction.JurisdictionRegistry
import bg.taxfiller.submission.client.BundledPackSource
import bg.taxfiller.submission.client.RegistryChannelOfferSource
import bg.taxfiller.submission.mapper.PreparationMapper
import com.fasterxml.jackson.databind.JsonNode
import com.fasterxml.jackson.databind.ObjectMapper
import com.fasterxml.jackson.databind.node.ObjectNode
import io.kotest.matchers.shouldBe
import org.junit.jupiter.api.Test
import org.junit.jupiter.params.ParameterizedTest
import org.junit.jupiter.params.provider.MethodSource

/**
 * Every filing channel decision of a BG 2026 preparation (CY16 table, written against submission's own rule before it
 * moved to the BG adapter, and kept green after): self-insured persons file electronically only (form 2001
 * instructions, чл. 53, ал. 7 ЗДДФЛ); anyone else electronically, on paper or by post. The service now asks the BG
 * adapter through the jurisdiction registry, and the response fields are mapped from its [ChannelOffer].
 */
class FilingChannelRulesTest {
    private val source = RegistryChannelOfferSource(JurisdictionRegistry.load(), BundledPackSource(), CountryCode.of("BG"))
    private val mapper = PreparationMapper(JSON, source)

    @ParameterizedTest(name = "{0}")
    @MethodSource("decisions")
    fun `the offer of each computation`(decision: Decision) {
        val preparation = SampleData.preparation()
        val snapshot = preparation.snapshot as ObjectNode
        if (decision.computation == null) {
            snapshot.remove("computation")
        } else {
            snapshot.set<JsonNode>("computation", JSON.readTree(decision.computation))
        }
        val response = mapper.toResponse(preparation)
        response.channels shouldBe decision.channels
        response.electronicOnly shouldBe (decision.channels == ONLY_ELECTRONIC)
        response.electronicOnlyReason shouldBe decision.reason
    }

    @Test
    fun `a year no adapter serves is offered electronic filing only, without a reason`() {
        val offer = source.offerFor(SampleData.preparation(taxYear = 2019))
        offer shouldBe RegistryChannelOfferSource.FALLBACK
        offer.channels shouldBe ONLY_ELECTRONIC
        offer.restrictionReason shouldBe null
    }

    /** One row: a computation (JSON, or null for none) and the expected channels and restriction code. */
    data class Decision(
        val name: String,
        val computation: String?,
        val channels: List<String>,
        val reason: String?,
    ) {
        override fun toString() = name
    }

    /** The table. */
    companion object {
        private val JSON = ObjectMapper()
        private val ALL = listOf("electronic", "paper", "post")
        private val ONLY_ELECTRONIC = listOf("electronic")
        private const val SELF = "self_insured_electronic_only"

        private fun open(
            name: String,
            computation: String?,
        ) = Decision(name, computation, ALL, null)

        private fun restricted(
            name: String,
            computation: String,
        ) = Decision(name, computation, ONLY_ELECTRONIC, SELF)

        @JvmStatic
        fun decisions(): List<Decision> =
            listOf(
                restricted("item 9 of Part I", """{"partI":{"selfInsured":true}}"""),
                restricted("item 9 as text true", """{"partI":{"selfInsured":"true"}}"""),
                restricted("item 9 as a non-zero number", """{"partI":{"selfInsured":1}}"""),
                restricted("a form 2004 attachment", """{"attachments":[{"id":"2004","partIIIRow":"14.1"}]}"""),
                restricted("a form 2004 attachment with a numeric id", """{"attachments":[{"id":2004}]}"""),
                restricted("a form 2004 attachment among others", """{"attachments":[{"id":"2001"},{"id":"2004"}]}"""),
                restricted("an equalisation", """{"equalisation":{"balance":"1.00"}}"""),
                restricted("an empty equalisation object", """{"equalisation":{}}"""),
                restricted(
                    "item 9 false but an equalisation",
                    """{"partI":{"selfInsured":false},"equalisation":{"balance":"0.00"}}""",
                ),
                open("no computation", null),
                open("an empty computation", "{}"),
                open("a computation that is not an object", "\"none\""),
                open(
                    "item 9 false, no equalisation, no attachments",
                    """{"partI":{"selfInsured":false},"equalisation":null,"attachments":[]}""",
                ),
                open("item 9 as text false", """{"partI":{"selfInsured":"false"}}"""),
                open("item 9 as other text", """{"partI":{"selfInsured":"yes"}}"""),
                open("item 9 as zero", """{"partI":{"selfInsured":0}}"""),
                open("item 9 null", """{"partI":{"selfInsured":null}}"""),
                open("Part I without item 9", """{"partI":{}}"""),
                open("other attachments only", """{"attachments":[{"id":"2001"},{"id":"6"}]}"""),
                open("an attachment without id", """{"attachments":[{}]}"""),
                open("an equalisation that is text", """{"equalisation":"1.00"}"""),
            )
    }
}
