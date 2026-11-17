package bg.taxfiller.submission

import bg.taxfiller.submission.render.MoneyFormat
import bg.taxfiller.submission.render.PdfBoxFormRenderer
import bg.taxfiller.submission.render.PdfTexts
import io.kotest.matchers.collections.shouldHaveAtLeastSize
import io.kotest.matchers.shouldBe
import io.kotest.matchers.string.shouldContain
import org.apache.pdfbox.Loader
import org.apache.pdfbox.text.PDFTextStripper
import org.junit.jupiter.api.Test
import java.time.Instant

class PdfRendererTest {
    private val renderer =
        PdfBoxFormRenderer(
            regularFont = resource("/fonts/DejaVuSans.ttf"),
            boldFont = resource("/fonts/DejaVuSans-Bold.ttf"),
        )

    private fun resource(path: String): ByteArray = javaClass.getResourceAsStream(path)!!.use { it.readAllBytes() }

    private fun pages(pdf: ByteArray): List<String> =
        Loader.loadPDF(pdf).use { doc ->
            (1..doc.numberOfPages).map { page ->
                PDFTextStripper()
                    .apply {
                        startPage = page
                        endPage = page
                    }.getText(doc)
            }
        }

    @Test
    fun `every page carries the prepared-not-filed footer in Bulgarian and English`() {
        val pdf = renderer.render(SampleData.preparation(SampleData.computation(extraRows = 160)))
        val pages = pages(pdf)
        pages shouldHaveAtLeastSize 3
        pages.forEachIndexed { i, text ->
            text shouldContain "Подготвено, не е подадено в НАП"
            text shouldContain "Prepared, not filed with the NRA"
            text shouldContain "стр. ${i + 1} / ${pages.size}"
        }
    }

    @Test
    fun `the title, the sections and the values of the snapshot are on the page, money in Bulgarian style`() {
        val text = pages(renderer.render(SampleData.preparation())).joinToString("\n")
        text shouldContain "Годишна данъчна декларация по чл. 50 ЗДДФЛ — 2026"
        text shouldContain "Част IV"
        text shouldContain "Приложение № 1"
        text shouldContain "Обща годишна данъчна основа"
        text shouldContain "Total annual tax base"
        text shouldContain "12 345,50 €"
        text shouldContain "7 391,42 €"
        text shouldContain "-1 234 567,89 €"
        text shouldContain "18 000,00 €"
        text shouldContain "Данъчна година / Tax year: 2026"
        text shouldContain "2026.0.4"
        text shouldContain "2026-11-17 06:30 UTC"
    }

    @Test
    fun `a BGN year is printed with lv`() {
        val text = pages(renderer.render(SampleData.preparation(currency = "BGN", taxYear = 2025))).joinToString("\n")
        text shouldContain "12 345,50 лв."
        text shouldContain "— 2025"
    }

    @Test
    fun `provisional parameters add the not-legal-advice note`() {
        val plain = pages(renderer.render(SampleData.preparation())).joinToString("\n")
        val provisional =
            pages(
                renderer.render(SampleData.preparation(SampleData.computation(verify = """["rate.final.interest"]"""))),
            ).joinToString("\n")
        plain.contains("правна консултация") shouldBe false
        provisional shouldContain "Това не е правна консултация"
    }

    @Test
    fun `rendering is deterministic and the document dates are the stored creation time`() {
        val preparation = SampleData.preparation()
        val first = renderer.render(preparation)
        val second = renderer.render(preparation)
        first.contentEquals(second) shouldBe true
        Loader.loadPDF(first).use {
            it.documentInformation.creationDate.toInstant() shouldBe Instant.parse("2026-11-17T06:30:00Z")
            it.documentInformation.modificationDate.toInstant() shouldBe Instant.parse("2026-11-17T06:30:00Z")
        }
    }

    @Test
    fun `characters the font lacks do not break rendering`() {
        val computation = SampleData.computation()
        val row = computation["formRows"][0] as com.fasterxml.jackson.databind.node.ObjectNode
        (row["label"] as com.fasterxml.jackson.databind.node.ObjectNode).put("bg", "Ред 中文 \u0000 край")
        pages(renderer.render(SampleData.preparation(computation))).joinToString("\n") shouldContain "край"
    }

    @Test
    fun `money is only formatted, never rounded`() {
        MoneyFormat.format("1234.5", "EUR") shouldBe "1 234,50 €"
        MoneyFormat.format("0.00", "EUR") shouldBe "0,00 €"
        MoneyFormat.format("999", "BGN") shouldBe "999,00 лв."
        MoneyFormat.format("1000000.005", "EUR") shouldBe "1 000 000,005 €"
        MoneyFormat.format("-412.50", "EUR") shouldBe "-412,50 €"
        MoneyFormat.format("n/a", "EUR") shouldBe "n/a"
        PdfTexts.FOOTER_BG shouldContain "Подготвено, не е подадено в НАП"
        PdfTexts.FOOTER_EN shouldContain "Prepared, not filed with the NRA"
    }
}
