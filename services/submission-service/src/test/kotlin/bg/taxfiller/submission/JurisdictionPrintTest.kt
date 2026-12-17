package bg.taxfiller.submission

import bg.taxfiller.jurisdiction.CountryCode
import bg.taxfiller.jurisdiction.DetailSources
import bg.taxfiller.jurisdiction.JurisdictionKey
import bg.taxfiller.jurisdiction.JurisdictionRegistry
import bg.taxfiller.submission.client.BundledPackSource
import bg.taxfiller.submission.config.JurisdictionConfig
import bg.taxfiller.submission.render.JurisdictionFormRenderer
import bg.taxfiller.submission.render.RenderFailedException
import io.kotest.assertions.throwables.shouldThrow
import io.kotest.matchers.collections.shouldBeEmpty
import io.kotest.matchers.shouldBe
import io.kotest.matchers.string.shouldStartWith
import org.junit.jupiter.api.Test

/** The print path of CY15: the adapter found through the registry, the texts from the bundled pack. */
class JurisdictionPrintTest {
    private val packs = BundledPackSource()
    private val renderer = JurisdictionFormRenderer(JurisdictionRegistry.load(), packs, CountryCode.of("BG"))

    @Test
    fun `the bundled pack is the current BG pack with its released checksum`() {
        val pack = packs.current(JurisdictionKey.of("BG", 2026))
        pack.header.key shouldBe JurisdictionKey.of("BG", 2026)
        pack.header.version shouldStartWith "2026."
        pack.checksum.length shouldBe 64
        (pack.read("messages.yaml")!!.size > 0) shouldBe true
        pack.read("parameters.yaml") shouldBe null
        shouldThrow<IllegalArgumentException> { packs.current(JurisdictionKey.of("BG", 2019)) }
    }

    @Test
    fun `a preparation is printed by the adapter with the pack's file name, and asks for the details its return needs`() {
        val rendered = renderer.render(SampleData.preparation())
        rendered.filename shouldBe "form-2001-2026.pdf"
        String(rendered.bytes.copyOfRange(0, 5)) shouldBe "%PDF-"
        renderer.detailSources(SampleData.preparation()).shouldBeEmpty()
        renderer.detailSources(SampleData.preparation(SampleData.appendix10())) shouldBe setOf(DetailSources.CASE_DETAILS)
    }

    @Test
    fun `a year no adapter serves cannot be rendered`() {
        val old = SampleData.preparation(taxYear = 2019)
        shouldThrow<RenderFailedException> { renderer.render(old) }
        shouldThrow<RenderFailedException> { renderer.detailSources(old) }
    }

    @Test
    fun `the configured countries are parsed like tax-engine's`() {
        JurisdictionConfig.parseCountries(" bg, DE ,") shouldBe setOf(CountryCode.of("BG"), CountryCode.of("DE"))
        JurisdictionConfig.parseCountries(" ") shouldBe null
    }
}
