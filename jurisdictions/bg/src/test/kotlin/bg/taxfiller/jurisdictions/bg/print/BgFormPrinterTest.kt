package bg.taxfiller.jurisdictions.bg.print

import bg.taxfiller.jurisdiction.DetailSources
import bg.taxfiller.jurisdiction.FormPrintException
import bg.taxfiller.jurisdiction.JurisdictionPack
import bg.taxfiller.jurisdictions.bg.BgFormPrinter
import bg.taxfiller.jurisdictions.bg.TestPacks
import io.kotest.assertions.throwables.shouldThrow
import io.kotest.matchers.collections.shouldBeEmpty
import io.kotest.matchers.collections.shouldContainExactlyInAnyOrder
import io.kotest.matchers.shouldBe
import io.kotest.matchers.string.shouldContain
import org.apache.pdfbox.Loader
import org.junit.jupiter.api.Test

class BgFormPrinterTest {
    private val printer = BgFormPrinter()

    /** BG/2026 with its messages replaced, to show where the texts come from. */
    private class PackWithMessages(
        private val messages: String,
        override val checksum: String,
    ) : JurisdictionPack by TestPacks.bg2026 {
        override fun read(path: String): ByteArray? = if (path == PrintTexts.FILE) messages.toByteArray() else TestPacks.bg2026.read(path)
    }

    @Test
    fun `the details it asks for follow the declarations and reliefs the return claims`() {
        printer.detailSources(PrintSamples.snapshot()).shouldBeEmpty()
        printer.detailSources(PrintSamples.snapshot(PrintSamples.bothForms())) shouldBe setOf(DetailSources.CHILDREN)
        printer.detailSources(PrintSamples.snapshot(PrintSamples.appendix10())) shouldBe setOf(DetailSources.CASE_DETAILS)
        val all = PrintSamples.appendix10().replace(""""attachments":[]""", """"attachments":[${PrintSamples.attachment("2006", "16")}]""")
        printer.detailSources(PrintSamples.snapshot(all)) shouldContainExactlyInAnyOrder
            listOf(DetailSources.CHILDREN, DetailSources.CASE_DETAILS)
        printer.detailSources(emptyMap()).shouldBeEmpty()
    }

    @Test
    fun `the title, footer, page label, document information and file name come from the pack's messages`() {
        val messages =
            """
            pdf:
              title: { bg: 'Заглавие от пакета {year}', en: 'Title from the pack {year}' }
              footer: { bg: 'Долен ред от пакета', en: 'Footer from the pack' }
              page: { bg: 'с. {page} от {pages}', en: 'p. {page} of {pages}' }
              document_title: { bg: 'Документ {year}', en: 'Document {year}' }
              document_subject: { bg: 'Предмет', en: 'Subject from the pack' }
              file_name: { bg: 'return-{year}.pdf', en: 'return-{year}.pdf' }
            """.trimIndent()
        val printed = printer.print(PackWithMessages(messages, "test-messages"), PrintSamples.request())
        printed.fileName shouldBe "return-2026.pdf"
        val text = PrintSamples.pages(printed.bytes).joinToString("\n")
        text shouldContain "Заглавие от пакета 2026"
        text shouldContain "Title from the pack 2026"
        text shouldContain "Долен ред от пакета"
        text shouldContain "с. 1 от 1 · p. 1 of 1"
        Loader.loadPDF(printed.bytes).use {
            it.documentInformation.title shouldBe "Document 2026"
            it.documentInformation.subject shouldBe "Subject from the pack"
        }
    }

    @Test
    fun `the real BG pack has every text, and the file name is the one the service always offered`() {
        printer.print(TestPacks.bg2026, PrintSamples.request()).fileName shouldBe "form-2001-2026.pdf"
    }

    @Test
    fun `a pack without the texts, or with one language missing, cannot print`() {
        val none = shouldThrow<FormPrintException> { printer.print(PackWithMessages("issues: {}\n", "no-pdf"), PrintSamples.request()) }
        none.cause!!.message shouldContain "pdf"
        val half = "pdf:\n  title: { bg: 'Заглавие' }\n"
        shouldThrow<FormPrintException> { printer.print(PackWithMessages(half, "half"), PrintSamples.request()) }
    }
}
