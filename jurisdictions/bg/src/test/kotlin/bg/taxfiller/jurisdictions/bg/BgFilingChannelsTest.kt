package bg.taxfiller.jurisdictions.bg

import bg.taxfiller.jurisdiction.ChannelOffer
import io.kotest.matchers.shouldBe
import org.junit.jupiter.params.ParameterizedTest
import org.junit.jupiter.params.provider.MethodSource
import java.math.BigInteger

/**
 * Every channel decision of the BG rule (CY16), on computations as maps: the stored-JSON form (the same table as
 * submission-service's FilingChannelRulesTest) and the Computation.tree form (equalisation as a list of none or one).
 */
class BgFilingChannelsTest {
    private val rules = BgFilingChannels()

    @ParameterizedTest(name = "{0}")
    @MethodSource("decisions")
    fun `the offer of each computation`(decision: Decision) {
        val offer = rules.offer(TestPacks.bg2026, decision.computation)
        offer.channels shouldBe (if (decision.selfInsured) ONLY_ELECTRONIC else ALL)
        offer.electronicOnly shouldBe decision.selfInsured
        offer.restrictionReason shouldBe (if (decision.selfInsured) BgFilingChannels.REASON_SELF_INSURED else null)
    }

    /** One row: a computation and whether it is offered electronic filing only. */
    data class Decision(
        val name: String,
        val computation: Map<String, Any?>,
        val selfInsured: Boolean,
    ) {
        override fun toString() = name
    }

    /** The table. */
    companion object {
        private val ALL = listOf("electronic", "paper", "post")
        private val ONLY_ELECTRONIC = listOf(ChannelOffer.ELECTRONIC)

        private fun partI(item9: Any?) = mapOf("partI" to mapOf("selfInsured" to item9))

        private fun attachments(vararg ids: Any?) = mapOf("attachments" to ids.map { mapOf("id" to it) })

        @JvmStatic
        fun decisions(): List<Decision> =
            listOf(
                Decision("item 9 of Part I", partI(true), true),
                Decision("item 9 as text true", partI("true"), true),
                Decision("item 9 as a non-zero number", partI(1), true),
                Decision("item 9 as a non-zero long", partI(1L), true),
                Decision("item 9 as a non-zero big integer", partI(BigInteger.TWO), true),
                Decision("a form 2004 attachment", attachments("2004"), true),
                Decision("a form 2004 attachment with a numeric id", attachments(2004), true),
                Decision("a form 2004 attachment among others", attachments("2001", "2004"), true),
                Decision("attachments as an object", mapOf("attachments" to mapOf("a" to mapOf("id" to "2004"))), true),
                Decision("an equalisation object", mapOf("equalisation" to mapOf("balance" to "1.00")), true),
                Decision("an empty equalisation object", mapOf("equalisation" to emptyMap<String, Any?>()), true),
                Decision("an equalisation in the tree", mapOf("equalisation" to listOf(mapOf("balance" to "1.00"))), true),
                Decision(
                    "item 9 false but an equalisation",
                    partI(false) + mapOf("equalisation" to mapOf("balance" to "0.00")),
                    true,
                ),
                Decision("an empty computation", emptyMap(), false),
                Decision(
                    "item 9 false, no equalisation, no attachments",
                    partI(false) + mapOf("equalisation" to null, "attachments" to emptyList<Any>()),
                    false,
                ),
                Decision("no equalisation in the tree", mapOf("equalisation" to emptyList<Any>()), false),
                Decision("item 9 as text false", partI("false"), false),
                Decision("item 9 as other text", partI("yes"), false),
                Decision("item 9 as zero", partI(0), false),
                Decision("item 9 null", partI(null), false),
                Decision("Part I without item 9", mapOf("partI" to emptyMap<String, Any?>()), false),
                Decision("other attachments only", attachments("2001", "6"), false),
                Decision("an attachment without id", mapOf("attachments" to listOf(emptyMap<String, Any?>())), false),
                Decision("an equalisation that is text", mapOf("equalisation" to "1.00"), false),
            )
    }
}
