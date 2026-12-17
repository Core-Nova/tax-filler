package bg.taxfiller.submission

import bg.taxfiller.jurisdiction.JurisdictionKey
import bg.taxfiller.submission.client.BundledPackSource
import bg.taxfiller.submission.client.ChannelOfferSource
import bg.taxfiller.submission.config.JurisdictionConfig
import bg.taxfiller.submission.render.FormPdfRenderer
import com.fasterxml.jackson.databind.JsonNode
import com.fasterxml.jackson.databind.ObjectMapper
import io.kotest.matchers.collections.shouldBeEmpty
import io.kotest.matchers.shouldBe
import io.kotest.matchers.string.shouldContain
import org.apache.pdfbox.Loader
import org.apache.pdfbox.text.PDFTextStripper
import org.junit.jupiter.api.Test

/**
 * CY21: a preparation of XT, the fictional test country, is printed and offered its filing channels by this service with
 * no change to its code. The XT adapter and its pack are on the test class path only (jurisdictions/xt,
 * `testRuntimeOnly`); the beans are built by [JurisdictionConfig] with the configuration an XT deployment would have
 * (`SUBMISSION_COUNTRIES=XT`, `SUBMISSION_DEFAULT_COUNTRY=XT`).
 */
class XtCountryPrintTest {
    private val config = JurisdictionConfig()
    private val registry = config.jurisdictionRegistry("XT")
    private val packs = config.packSource()
    private val renderer: FormPdfRenderer = config.formPdfRenderer(registry, packs, "XT")
    private val channels: ChannelOfferSource = config.channelOfferSource(registry, packs, "XT")

    /** The XT computation as tax-engine returns it for wages 25000.00 and 2400.00 withheld (golden case 01). */
    private fun computation(balance: String): JsonNode =
        ObjectMapper().readTree(
            """
            {"country":"XT","taxYear":2026,"currency":"XTS","wages":"25000.00","taxDue":"2500.00","withheld":"2400.00",
             "balance":"$balance","issues":[],
             "formRows":[
               {"code":"1","label":{"en":"Wages"},"value":"25000.00"},
               {"code":"2","label":{"en":"Tax due"},"value":"2500.00"},
               {"code":"3","label":{"en":"Tax withheld"},"value":"2400.00"},
               {"code":"4","label":{"en":"To pay (negative: refund)"},"value":"$balance"}]}
            """.trimIndent(),
        )

    @Test
    fun `the bundled pack source reads the XT pack from the class path`() {
        val pack = BundledPackSource().current(JurisdictionKey.of("XT", 2026))
        pack.header.currency.currencyCode shouldBe "XTS"
        pack.checksum shouldBe "unreleased"
    }

    @Test
    fun `an XT preparation is printed by the XT adapter with the texts of the XT pack`() {
        val preparation = SampleData.preparation(computation("100.00"), currency = "XTS")
        renderer.detailSources(preparation).shouldBeEmpty()
        val rendered = renderer.render(preparation)
        rendered.filename shouldBe "xt-return-2026.pdf"
        val text = Loader.loadPDF(rendered.bytes).use { PDFTextStripper().getText(it) }
        text shouldContain "XT annual return 2026 (fictional test country)"
        text shouldContain "XTS 25,000.00"
        text shouldContain "Test document of a fictional country. Not a tax return."
    }

    @Test
    fun `the XT filing channels come from the XT adapter`() {
        channels.offerFor(SampleData.preparation(computation("100.00"), currency = "XTS")).channels shouldBe listOf("electronic", "paper")
        val refund = channels.offerFor(SampleData.preparation(computation("-76.55"), currency = "XTS"))
        refund.channels shouldBe listOf("electronic")
        refund.restrictionReason shouldBe "refund_electronic_only"
    }
}
