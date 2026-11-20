package bg.taxfiller.submission

import bg.taxfiller.submission.model.FilingChannelRules
import com.fasterxml.jackson.databind.ObjectMapper
import io.kotest.matchers.shouldBe
import org.junit.jupiter.api.Test

/** Self-insured persons file electronically only (form 2001 instructions, чл. 53, ал. 7 ЗДДФЛ): no paper, no post. */
class FilingChannelRulesTest {
    private val json = ObjectMapper()

    private fun offer(computation: String) = FilingChannelRules.offerFor(json.readTree(computation))

    @Test
    fun `item 9 of Part I makes the offer electronic only`() {
        val o = offer("""{"partI":{"selfInsured":true}}""")
        o.channels shouldBe listOf("electronic")
        o.electronicOnly shouldBe true
        o.electronicOnlyReason shouldBe "self_insured_electronic_only"
    }

    @Test
    fun `a form 2004 attachment or an equalisation also counts, so an old snapshot is never offered paper by mistake`() {
        offer("""{"attachments":[{"id":"2004","partIIIRow":"14.1"}]}""").channels shouldBe listOf("electronic")
        offer("""{"equalisation":{"balance":"1.00"}}""").channels shouldBe listOf("electronic")
    }

    @Test
    fun `anyone else may file electronically, on paper or by post`() {
        offer("""{"partI":{"selfInsured":false},"equalisation":null,"attachments":[]}""").channels shouldBe
            listOf("electronic", "paper", "post")
        FilingChannelRules.offerFor(null).electronicOnly shouldBe false
        offer("{}").electronicOnlyReason shouldBe null
    }
}
