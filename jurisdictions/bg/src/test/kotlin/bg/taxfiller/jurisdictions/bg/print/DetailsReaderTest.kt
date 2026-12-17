package bg.taxfiller.jurisdictions.bg.print

import io.kotest.matchers.shouldBe
import org.junit.jupiter.api.Test

class DetailsReaderTest {
    @Test
    fun `reads the children answer of filing-service`() {
        val read = DetailsReader.children(PrintSamples.children())!!
        read.caseVersion shouldBe 3
        read.whole shouldBe true
        read.declarant.personalId shouldBe PrintSamples.DECLARANT_ID
        read.children.size shouldBe 2
        read.children[1].disabled shouldBe true
        read.children[1].decision?.number shouldBe "ТЕЛК-0042"
        read.children[1].decision?.validUntil shouldBe null
        read.children[0].otherParent?.firstName shouldBe "Друга"
    }

    @Test
    fun `reads the spouse and the repaired home, and nothing stored is no data`() {
        val parties = DetailsReader.parties(PrintSamples.caseDetails())!!
        parties.caseVersion shouldBe 3
        parties.spouse?.loanSignedBy shouldBe "both"
        parties.home?.settlement shouldBe "Тестоград"
        val none = DetailsReader.parties(PrintSamples.map("""{"case":{"version":2},"stored":{"details":{},"spouse":null}}"""))!!
        none.spouse shouldBe null
        none.home shouldBe null
    }

    @Test
    fun `an answer without its case version, declarant or stored details is not available`() {
        DetailsReader.children(null) shouldBe null
        DetailsReader.children(PrintSamples.map("""{"whole":true,"declarant":{},"children":[]}""")) shouldBe null
        DetailsReader.children(PrintSamples.map("""{"caseVersion":3,"children":[]}""")) shouldBe null
        DetailsReader.parties(null) shouldBe null
        DetailsReader.parties(PrintSamples.map("""{"stored":{}}""")) shouldBe null
        DetailsReader.parties(PrintSamples.map("""{"case":{"version":3}}""")) shouldBe null
    }
}
