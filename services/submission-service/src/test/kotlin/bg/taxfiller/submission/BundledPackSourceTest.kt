package bg.taxfiller.submission

import bg.taxfiller.jurisdiction.JurisdictionKey
import bg.taxfiller.submission.client.BundledPackSource
import io.kotest.assertions.throwables.shouldThrow
import io.kotest.matchers.shouldBe
import io.kotest.matchers.string.shouldContain
import org.junit.jupiter.api.Test

class BundledPackSourceTest {
    private val packs = BundledPackSource()

    @Test
    fun `a year that has only the rules of its months counts as a year without a pack (TX26)`() {
        val refused = shouldThrow<IllegalArgumentException> { packs.current(JurisdictionKey.of("BG", 2027)) }
        refused.message shouldContain "no annual return"
        val open = packs.current(JurisdictionKey.of("BG", 2026))
        open.header.key.taxYear shouldBe 2026
    }
}
