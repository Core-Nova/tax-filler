package bg.taxfiller.pdf

import io.kotest.assertions.throwables.shouldThrow
import io.kotest.matchers.shouldBe
import io.kotest.matchers.string.shouldContain
import org.apache.pdfbox.Loader
import org.apache.pdfbox.text.PDFTextStripper
import org.junit.jupiter.api.Test
import java.time.Instant

class PdfAssemblyTest {
    private val info = PdfInfo("Test form", "A synthetic document", "taxfiller tests", Instant.parse("2026-11-17T06:30:00Z"))
    private val footer = PdfFooter(listOf("Първи ред на бележката", "Second footer line")) { page, pages -> "p. $page / $pages" }

    private fun build(
        rows: Int,
        seed: String = "seed",
    ): ByteArray =
        PdfAssembly.build(info, footer, seed) { w ->
            w.title("Заглавие €", "Title")
            w.meta("Meta line")
            w.note("A note \u0000 with a control character and 中文 the font lacks")
            w.section("Раздел", "Section")
            for (i in 1..rows) w.row("Ред $i", "Row $i", "$i,00 €")
            w.pageBreak()
            w.gap()
            w.row("Последен", "Last", "")
        }

    private fun pages(pdf: ByteArray): List<String> =
        Loader.loadPDF(pdf).use { doc ->
            (1..doc.numberOfPages).map { n ->
                PDFTextStripper()
                    .apply {
                        startPage = n
                        endPage = n
                    }.getText(doc)
            }
        }

    @Test
    fun `every page gets the footer lines and its page label once the count is known`() {
        val all = pages(build(rows = 120))
        (all.size >= 4) shouldBe true
        all.forEachIndexed { i, text ->
            text shouldContain "Първи ред на бележката"
            text shouldContain "Second footer line"
            text shouldContain "p. ${i + 1} / ${all.size}"
        }
        all.first() shouldContain "Заглавие €"
        all.first() shouldContain "Ред 1"
        all.last() shouldContain "Последен"
    }

    @Test
    fun `the same input gives the same bytes, the dates are the given time and the id follows the seed`() {
        val first = build(rows = 3)
        first.contentEquals(build(rows = 3)) shouldBe true
        first.contentEquals(build(rows = 3, seed = "other")) shouldBe false
        Loader.loadPDF(first).use {
            it.documentInformation.title shouldBe "Test form"
            it.documentInformation.subject shouldBe "A synthetic document"
            it.documentInformation.creator shouldBe "taxfiller tests"
            it.documentInformation.producer shouldBe "Apache PDFBox"
            it.documentInformation.creationDate.toInstant() shouldBe info.created
            it.documentInformation.modificationDate.toInstant() shouldBe info.created
        }
    }

    @Test
    fun `a failure in the content is a build exception`() {
        shouldThrow<PdfBuildException> { PdfAssembly.build(info, footer, "x") { error("broken content") } }
    }

    @Test
    fun `the bundled fonts have Cyrillic and the euro sign`() {
        pages(build(rows = 1)).first() shouldContain "Раздел / Section"
        (BundledFonts.regular().size > 0) shouldBe true
        (BundledFonts.bold().size > 0) shouldBe true
    }
}
