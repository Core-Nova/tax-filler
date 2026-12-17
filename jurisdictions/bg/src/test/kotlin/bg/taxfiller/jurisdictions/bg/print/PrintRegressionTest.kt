package bg.taxfiller.jurisdictions.bg.print

import bg.taxfiller.jurisdiction.PrintRequest
import bg.taxfiller.jurisdictions.bg.BgFormPrinter
import bg.taxfiller.jurisdictions.bg.TestPacks
import io.kotest.matchers.shouldBe
import org.junit.jupiter.api.DynamicTest
import org.junit.jupiter.api.TestFactory

/**
 * The printed return is the same as before the layout moved here (CY15): for each synthetic case the text PDFBox extracts
 * from every page, and so the page count, equals the baseline captured from submission-service's renderer before the
 * move (`src/test/resources/print/baseline/<case>.txt`, pages separated by a form feed). The PDF bytes were also
 * compared once, at the move: identical. After an intended layout change, regenerate a case's text and review the diff.
 */
class PrintRegressionTest {
    private val printer = BgFormPrinter()

    private fun resource(name: String): String =
        requireNotNull(javaClass.getResourceAsStream("/print/baseline/$name")) { "no baseline $name" }
            .use { it.readAllBytes().toString(Charsets.UTF_8) }
            .replace("\r\n", "\n")

    private fun stored(name: String) = PrintSamples.map(resource("$name.snapshot.json"))

    private fun cases(): Map<String, PrintRequest> {
        val s = PrintSamples
        val plain =
            listOf(
                "plain",
                "multipage",
                "corrective",
                "forms-blank",
                "form-2005-only",
                "self-insured",
                "rows-2004",
                "provisional",
                "app10-unavailable",
                "visual",
                "odd-glyphs",
            ).associateWith { s.request(stored(it)) }
        return plain +
            mapOf(
                "forms-filled" to s.request(stored("forms-filled"), s.withChildren(s.children())),
                "forms-masked" to s.request(stored("forms-masked"), s.withChildren(s.children(masked = true))),
                "forms-changed" to s.request(stored("forms-changed"), s.withChildren(s.children(caseVersion = 4))),
                "app10-filled" to s.request(stored("app10-filled"), s.withCaseDetails(s.caseDetails())),
                "app10-masked" to s.request(stored("app10-masked"), s.withCaseDetails(s.caseDetails(masked = true))),
                "app10-changed" to s.request(stored("app10-changed"), s.withCaseDetails(s.caseDetails(caseVersion = 4))),
                "app10-home-only" to s.request(stored("app10-home-only"), s.withCaseDetails(s.caseDetails())),
                "bgn-2025" to s.request(stored("bgn-2025"), taxYear = 2025, currency = "BGN"),
            )
    }

    @TestFactory
    fun `every synthetic case prints the same text on the same pages as before the move`(): List<DynamicTest> =
        cases().map { (name, request) ->
            DynamicTest.dynamicTest(name) {
                val pdf = printer.print(TestPacks.bg2026, request).bytes
                val expected = resource("$name.txt")
                val actual = PrintSamples.pages(pdf)
                actual.size shouldBe expected.split("\u000c\n").size
                actual.joinToString("\u000c\n") shouldBe expected
            }
        }
}
