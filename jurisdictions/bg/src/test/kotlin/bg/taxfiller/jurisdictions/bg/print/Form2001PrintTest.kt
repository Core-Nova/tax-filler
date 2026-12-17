package bg.taxfiller.jurisdictions.bg.print

import bg.taxfiller.jurisdictions.bg.BgFormPrinter
import bg.taxfiller.jurisdictions.bg.TestPacks
import bg.taxfiller.jurisdictions.bg.print.PrintSamples.CHILDREN_RELIEF
import bg.taxfiller.jurisdictions.bg.print.PrintSamples.FIRST_CHILD_ID
import bg.taxfiller.jurisdictions.bg.print.PrintSamples.SECOND_CHILD_ID
import bg.taxfiller.jurisdictions.bg.print.PrintSamples.SPOUSE_EGN
import bg.taxfiller.jurisdictions.bg.print.PrintSamples.attachment
import bg.taxfiller.jurisdictions.bg.print.PrintSamples.computation
import bg.taxfiller.jurisdictions.bg.print.PrintSamples.request
import bg.taxfiller.jurisdictions.bg.print.PrintSamples.snapshot
import io.kotest.matchers.collections.shouldHaveAtLeastSize
import io.kotest.matchers.shouldBe
import io.kotest.matchers.string.shouldContain
import io.kotest.matchers.string.shouldNotContain
import org.apache.pdfbox.Loader
import org.junit.jupiter.api.Test
import java.time.Instant

/** The layout of form 2001 (moved with the printer from submission-service's PdfRendererTest in CY15). */
class Form2001PrintTest {
    private val printer = BgFormPrinter()
    private val pack = TestPacks.bg2026

    private fun print(
        snapshot: Map<String, Any?> = snapshot(),
        details: Map<String, Map<String, Any?>> = emptyMap(),
    ): ByteArray = printer.print(pack, request(snapshot, details)).bytes

    private fun pages(pdf: ByteArray) = PrintSamples.pages(pdf)

    private fun flat(pdf: ByteArray): String = pages(pdf).joinToString(" ") { it.replace(Regex("\\s+"), " ") }

    @Test
    fun `every page carries the prepared-not-filed footer in Bulgarian and English`() {
        val pages = pages(print(snapshot(computation(extraRows = 160))))
        pages shouldHaveAtLeastSize 3
        pages.forEachIndexed { i, text ->
            text shouldContain "Подготвено, не е подадено в НАП"
            text shouldContain "Prepared, not filed with the NRA"
            text shouldContain "стр. ${i + 1} / ${pages.size}"
        }
    }

    @Test
    fun `the title, the sections and the values of the snapshot are on the page, money in Bulgarian style`() {
        val text = pages(print()).joinToString("\n")
        text shouldContain "Годишна данъчна декларация по чл. 50 ЗДДФЛ — 2026"
        text shouldContain "Част IV"
        text shouldContain "Приложение № 1"
        text shouldContain "Total annual tax base"
        text shouldContain "12 345,50 €"
        text shouldContain "-1 234 567,89 €"
        text shouldContain "Данъчна година / Tax year: 2026"
        text shouldContain "2026.0.4"
        text shouldContain "2026-11-17 06:30 UTC"
    }

    @Test
    fun `a corrective return is marked at the top of the first page, an original is not`() {
        pages(print()).first().contains("Коригираща декларация") shouldBe false
        val first = pages(print(snapshot(corrective = true))).first()
        first shouldContain "Коригираща декларация"
        first shouldContain "Corrective return"
    }

    @Test
    fun `forms 2005 and 2006 get marked helper sheets, blank without the children data`() {
        val all = pages(print(snapshot(PrintSamples.bothForms()))).map { it.replace(Regex("\\s+"), " ") }
        all[0] shouldContain "ред 15 / row 15: образец 2005"
        val text = all.joinToString(" ")
        text shouldContain "ПОМОЩЕН ЛИСТ, НЕ Е ОФИЦИАЛНИЯТ ОБРАЗЕЦ"
        text shouldContain "6 135,50 €"
        text shouldContain "Няма въведени данни за децата"
        text shouldContain "Решение на ТЕЛК/НЕЛК"
    }

    @Test
    fun `the sheets are pre-filled from the children of the same case version, never from another or masked`() {
        val both = snapshot(PrintSamples.bothForms())
        val filled = flat(print(both, PrintSamples.withChildren(PrintSamples.children())))
        filled shouldContain FIRST_CHILD_ID
        filled shouldContain SECOND_CHILD_ID
        filled shouldContain "04.03.2018"
        filled shouldContain "пожизнено / for life"
        val masked = flat(print(both, PrintSamples.withChildren(PrintSamples.children(masked = true))))
        masked shouldContain "Детенце"
        masked.contains("******") shouldBe false
        val changed = flat(print(both, PrintSamples.withChildren(PrintSamples.children(caseVersion = 4))))
        changed shouldContain "променени след подготовката"
        changed.contains(FIRST_CHILD_ID) shouldBe false
    }

    @Test
    fun `only the declaration Part III lists gets a sheet, and a self-insured return says electronic only`() {
        val only2005 = computation(extra = mapOf("attachments" to "[${attachment("2005", "15")}]", "reliefs" to CHILDREN_RELIEF))
        flat(print(snapshot(only2005))).contains("образец 2006 (чл. 22г") shouldBe false
        val selfInsured = computation(selfInsured = true, extra = mapOf("attachments" to "[${attachment("2004", "14.1")}]"))
        val text = flat(print(snapshot(selfInsured)))
        text shouldContain "само по електронен път"
        text shouldContain "ред 14.1 / row 14.1: образец 2004"
    }

    @Test
    fun `Appendix 10 prints the spouse and the repaired home from the same case version, blank lines otherwise`() {
        val app10 = snapshot(PrintSamples.appendix10())
        val text = flat(print(app10, PrintSamples.withCaseDetails(PrintSamples.caseDetails())))
        text shouldContain "Приложение № 10, част V: съпруг или съпруга"
        text shouldContain SPOUSE_EGN
        text shouldContain "Тестоград"
        val masked = flat(print(app10, PrintSamples.withCaseDetails(PrintSamples.caseDetails(masked = true))))
        masked.contains(SPOUSE_EGN) shouldBe false
        masked.contains("******") shouldBe false
        flat(print(app10)) shouldContain "Данните не можаха да се прочетат"
        flat(print(app10, PrintSamples.withCaseDetails(PrintSamples.caseDetails(caseVersion = 4)))) shouldContain
            "променени след подготовката"
        flat(print(snapshot(), PrintSamples.withCaseDetails(PrintSamples.caseDetails()))).contains("част V: съпруг") shouldBe false
    }

    @Test
    fun `a BGN year is printed with lv, and provisional parameters add the not-legal-advice note`() {
        val bgn = printer.print(pack, request(snapshot(taxYear = 2025, currency = "BGN"), taxYear = 2025, currency = "BGN"))
        pages(bgn.bytes).joinToString("\n") shouldContain "12 345,50 лв."
        bgn.fileName shouldBe "form-2001-2025.pdf"
        flat(print()).contains("правна консултация") shouldBe false
        flat(print(snapshot(computation(verify = """["rate.final.interest"]""")))) shouldContain "Това не е правна консултация"
    }

    @Test
    fun `printing is deterministic and the document dates are the stored creation time`() {
        val first = print()
        first.contentEquals(print()) shouldBe true
        Loader.loadPDF(first).use {
            it.documentInformation.creationDate.toInstant() shouldBe Instant.parse("2026-11-17T06:30:00Z")
            it.documentInformation.title shouldBe "Form 2001 2026 (prepared, not filed)"
            it.documentInformation.creator shouldBe "taxfiller submission-service"
        }
    }

    @Test
    fun `the code of a personal number is told by checksum`() {
        PersonalNumbers.isEgn(SPOUSE_EGN) shouldBe true
        PersonalNumbers.isLnch(SPOUSE_EGN) shouldBe false
        PersonalNumbers.isEgn("1234567893") shouldBe false
        PersonalNumbers.isLnch("1234567893") shouldBe true
        PersonalNumbers.isEgn("9001150002") shouldBe false
        PersonalNumbers.isEgn("90011") shouldBe false
        PersonalNumbers.isEgn("90a1150001") shouldBe false
    }

    @Test
    fun `money is only formatted in the Bulgarian style, never rounded`() {
        BgMoney.format("1234.5", "EUR") shouldBe "1 234,50 €"
        BgMoney.format("999", "BGN") shouldBe "999,00 лв."
        BgMoney.format("1000000.005", "EUR") shouldBe "1 000 000,005 €"
        BgMoney.format("n/a", "EUR") shouldBe "n/a"
    }

    @Test
    fun `only the appendices Part III lists are printed, rows of others are left out`() {
        val unlisted =
            PrintSamples.row("app5.total.amount", "Общо по приложение 5", "Appendix 5 total", "0.00") + "," +
                PrintSamples.row("app6.total.amount", "Общо по приложение 6", "Appendix 6 total", "0.00")
        val text = flat(print(snapshot(computation(extraRows = 1, extra = mapOf("rows" to unlisted)))))
        text shouldContain "Приложение № 1"
        text shouldContain "Приложение № 3"
        text shouldNotContain "Приложение № 5"
        text shouldNotContain "Приложение № 6"
        text shouldNotContain "Appendix 5 total"
        text shouldContain "Приложения (част III) / Appendices (Part III): 1, 3"
    }

    @Test
    fun `unlisted appendices do not add pages`() {
        val unlisted = (5..9).joinToString(",") { PrintSamples.row("app$it.total.amount", "Общо $it", "Total $it", "0.00") }
        val plain = pages(print()).size
        pages(print(snapshot(computation(extraRows = 1, extra = mapOf("rows" to unlisted))))).size shouldBe plain
    }

    @Test
    fun `a computation without an appendices list prints every appendix it has rows for`() {
        val raw = computation(extraRows = 1).replace(Regex("\"appendices\":\\[[^\\]]*\\],"), "")
        flat(print(snapshot(raw))) shouldContain "Приложение № 3"
    }
}
