package bg.taxfiller.jurisdictions.xt

import bg.taxfiller.jurisdiction.CalculationInput
import bg.taxfiller.jurisdiction.FormPrintException
import bg.taxfiller.jurisdiction.JurisdictionKey
import bg.taxfiller.jurisdiction.PrintRequest
import io.kotest.assertions.throwables.shouldThrow
import io.kotest.matchers.collections.shouldBeEmpty
import io.kotest.matchers.shouldBe
import io.kotest.matchers.string.shouldContain
import org.apache.pdfbox.Loader
import org.apache.pdfbox.text.PDFTextStripper
import org.junit.jupiter.api.Test
import java.time.Instant

/** CY21: form XT-1 printed on libs/pdf with the pack's texts. */
class XtFormPrinterTest {
    private val pack = XtTestPack
    private val printer = XtModule().formPrinter(2026)

    private fun snapshot(): Map<String, Any?> {
        val document =
            XtModule()
                .calculator(
                    2026,
                ).calculate(pack, CalculationInput(answers = mapOf("W1" to "yes", "W2" to "12345.00")))
                .computation.document
        val rows = (document as XtReturn).formRows.map { mapOf("code" to it.code, "label" to it.label, "value" to it.value) }
        return mapOf("computation" to mapOf("formRows" to rows, "balance" to document.balance))
    }

    private fun request(snapshot: Map<String, Any?>) =
        PrintRequest(
            jurisdiction = JurisdictionKey.of("XT", 2026),
            documentId = "00000000-0000-4000-8000-000000000001",
            caseVersion = 1,
            packVersion = "2026.0.1",
            currency = "XTS",
            createdAt = Instant.parse("2027-01-10T08:00:00Z"),
            snapshotSha256 = "0".repeat(64),
            snapshot = snapshot,
        )

    @Test
    fun `the PDF has the pack's title, footer and file name in its default language (qaa) and the rows in XTS`() {
        printer.detailSources(snapshot()).shouldBeEmpty()
        val printed = printer.print(pack, request(snapshot()))
        printed.fileName shouldBe "xt-return-2026.pdf"
        val text = Loader.loadPDF(printed.bytes).use { PDFTextStripper().getText(it) }
        text shouldContain "[[XT annual return 2026 (fictional test country)]]"
        text shouldContain "Test document of a fictional country. Not a tax return."
        text shouldContain "page 1 / 1"
        text shouldContain "XTS 12,345.00"
        text shouldContain "XTS 1,234.50"
        Loader.loadPDF(printed.bytes).use { it.documentInformation.title } shouldBe "[[XT return 2026]]"
    }

    @Test
    fun `printing is deterministic, and a snapshot without rows cannot be printed`() {
        printer.print(pack, request(snapshot())).bytes.contentEquals(printer.print(pack, request(snapshot())).bytes) shouldBe true
        shouldThrow<FormPrintException> { printer.print(pack, request(mapOf("computation" to emptyMap<String, Any?>()))) }
    }
}
