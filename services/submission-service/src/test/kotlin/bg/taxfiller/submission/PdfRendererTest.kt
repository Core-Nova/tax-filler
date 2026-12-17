package bg.taxfiller.submission

import bg.taxfiller.submission.render.MoneyFormat
import bg.taxfiller.submission.render.PdfBoxFormRenderer
import bg.taxfiller.submission.render.PdfTexts
import bg.taxfiller.submission.render.PersonalNumbers
import com.fasterxml.jackson.databind.ObjectMapper
import com.fasterxml.jackson.databind.node.ObjectNode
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
    fun `a corrective return is marked at the top of the first page, an original is not`() {
        val original = SampleData.preparation()
        pages(renderer.render(original)).first().contains("Коригираща декларация") shouldBe false
        val snapshot = (original.snapshot as ObjectNode).deepCopy().put("corrective", true)
        val first = pages(renderer.render(original.copy(snapshot = snapshot))).first()
        first shouldContain "Коригираща декларация"
        first shouldContain "Corrective return"
    }

    private val childrenRelief = """[{"key":"children","allowed":"6135.50"},{"key":"children_disabled","allowed":"3067.75"}]"""

    @Test
    fun `a return with no attachments has no attachment sheet and no electronic-only note`() {
        val text = pages(renderer.render(SampleData.preparation())).joinToString("\n")
        text.contains("ПОМОЩЕН ЛИСТ") shouldBe false
        text.contains("само по електронен път") shouldBe false
        text.contains("Други приложения") shouldBe false
    }

    @Test
    fun `forms 2005 and 2006 are rendered as marked sheets with the relief, blank child data and the other-parent statement`() {
        val computation =
            SampleData.computation(
                extra =
                    mapOf(
                        "attachments" to "[${SampleData.attachment("2005", "15")},${SampleData.attachment("2006", "16")}]",
                        "reliefs" to childrenRelief,
                    ),
            )
        val all = pages(renderer.render(SampleData.preparation(computation))).map { it.replace(Regex("\\s+"), " ") }
        val first = all[0]
        first shouldContain "ред 15 / row 15: образец 2005"
        first shouldContain "ред 16 / row 16: образец 2006"
        val sheet2005 = all.drop(1).takeWhile { !it.contains("образец 2006 (чл. 22г") }.joinToString(" ")
        sheet2005 shouldContain "образец 2005 (чл. 22в, ал. 8 ЗДДФЛ)"
        sheet2005 shouldContain "ПОМОЩЕН ЛИСТ, НЕ Е ОФИЦИАЛНИЯТ ОБРАЗЕЦ"
        sheet2005 shouldContain "HELPER SHEET, NOT THE OFFICIAL FORM"
        sheet2005 shouldContain "6 135,50 €"
        sheet2005 shouldContain "Част I. Данни за декларатора"
        sheet2005 shouldContain "Част II. Таблица 2"
        sheet2005 shouldContain "т. 6.4 ЕГН/ЛН/ЛНЧ"
        sheet2005 shouldContain "Няма въведени данни за децата"
        sheet2005 shouldContain "няма да ползва облекчението"
        sheet2005 shouldContain "will not claim the relief"
        sheet2005 shouldContain "Подготвено, не е подадено в НАП"
        val sheet2006 = all.dropWhile { !it.contains("образец 2006 (чл. 22г") }.joinToString(" ")
        sheet2006 shouldContain "образец 2006 (чл. 22г, ал. 7 ЗДДФЛ)"
        sheet2006 shouldContain "3 067,75 €"
        sheet2006 shouldContain "Решение на ТЕЛК/НЕЛК"
        sheet2006 shouldContain "няма да ползва облекчението"
    }

    private fun bothForms() =
        SampleData.computation(
            extra =
                mapOf(
                    "attachments" to "[${SampleData.attachment("2005", "15")},${SampleData.attachment("2006", "16")}]",
                    "reliefs" to childrenRelief,
                ),
        )

    private fun sheets(text: List<String>): Pair<String, String> {
        val flat = text.map { it.replace(Regex("\\s+"), " ") }
        val at2006 = flat.indexOfFirst { it.contains("образец 2006 (чл. 22г") }
        return flat.subList(1, at2006).joinToString(" ") to flat.drop(at2006).joinToString(" ")
    }

    @Test
    fun `the sheets are pre-filled from the children of the same case version, form 2006 with the disabled child only`() {
        val (s2005, s2006) = sheets(pages(renderer.render(SampleData.preparation(bothForms()), SampleData.declaration())))
        s2005 shouldContain SampleData.declarant.personalId!!
        s2005 shouldContain "Образцов"
        s2005 shouldContain SampleData.firstChild.personalId!!
        s2005 shouldContain SampleData.secondChild.personalId!!
        s2005 shouldContain "04.03.2018"
        s2005 shouldContain "т. 1 родител, който не е лишен от родителски права"
        s2005 shouldContain "ЕС или ЕИП / EU or EEA"
        s2005 shouldContain SampleData.otherParent.personalId!!
        s2005 shouldContain "[ X ]"
        s2005.contains("Няма въведени данни") shouldBe false
        s2006 shouldContain SampleData.secondChild.personalId!!
        s2006.contains(SampleData.firstChild.personalId!!) shouldBe false
        s2006 shouldContain "ТЕЛК-0042"
        s2006 shouldContain "01.02.2024"
        s2006 shouldContain "пожизнено / for life"
        // the statements the person makes stay for the signature
        s2005 shouldContain "[ ]"
    }

    @Test
    fun `masked numbers print as blank lines, the names stay`() {
        val (s2005, _) = sheets(pages(renderer.render(SampleData.preparation(bothForms()), SampleData.declaration(masked = true))))
        s2005 shouldContain "Детенце"
        s2005.contains("******") shouldBe false
        s2005.contains(SampleData.firstChild.personalId!!.takeLast(4) + " ") shouldBe false
    }

    @Test
    fun `children data of another case version are not printed`() {
        val (s2005, _) = sheets(pages(renderer.render(SampleData.preparation(bothForms()), SampleData.declaration(caseVersion = 4))))
        s2005 shouldContain "променени след подготовката"
        s2005.contains("Детенце") shouldBe false
        s2005.contains(SampleData.firstChild.personalId!!) shouldBe false
    }

    @Test
    fun `only the declaration that Part III lists gets a sheet`() {
        val computation =
            SampleData.computation(extra = mapOf("attachments" to "[${SampleData.attachment("2005", "15")}]", "reliefs" to childrenRelief))
        val all = pages(renderer.render(SampleData.preparation(computation)))
        all shouldHaveAtLeastSize 2
        all.joinToString("\n").contains("образец 2006 (чл. 22г") shouldBe false
    }

    @Test
    fun `a self-insured return says it is filed electronically only and lists form 2004 in Part III`() {
        val computation =
            SampleData.computation(
                selfInsured = true,
                extra =
                    mapOf(
                        "attachments" to "[${SampleData.attachment("2004", "14.1")}]",
                    ),
            )
        val text = pages(renderer.render(SampleData.preparation(computation))).joinToString("\n")
        text shouldContain "само по електронен път"
        text shouldContain "electronically only"
        text shouldContain "ред 14.1 / row 14.1: образец 2004"
    }

    @Test
    fun `rows of form 2004 print as their own section`() {
        val computation = SampleData.computation()
        (computation["formRows"] as com.fasterxml.jackson.databind.node.ArrayNode).add(
            ObjectMapper().readTree(SampleData.row("att2004.balance", "Вноски за довнасяне", "Contributions to pay", "1501.20")),
        )
        val text = pages(renderer.render(SampleData.preparation(computation))).joinToString("\n")
        text shouldContain "образец 2004"
        text shouldContain "1 501,20 €"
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

    private fun flat(pdf: ByteArray): String = pages(pdf).joinToString(" ") { it.replace(Regex("\\s+"), " ") }

    private fun appendix10(pdf: ByteArray): Pair<String, String> {
        val text = flat(pdf)
        val spouse = text.indexOf("Приложение № 10, част V: съпруг или съпруга")
        val home = text.indexOf("Приложение № 10, част VIII: адрес на жилището")
        (spouse >= 0) shouldBe true
        (home > spouse) shouldBe true
        return text.substring(spouse, home) to text.substring(home)
    }

    @Test
    fun `Appendix 10 prints the spouse (Part V) and the repaired home (Part VIII) after its rows, from the same case version`() {
        val pdf = renderer.render(SampleData.preparation(SampleData.appendix10()), parties = SampleData.parties())
        val text = flat(pdf)
        (text.indexOf("Част V, т. 8") < text.indexOf("Приложение № 10, част V")) shouldBe true
        val (spouse, home) = appendix10(pdf)
        spouse shouldContain "т. 6.1 Собствено име"
        spouse shouldContain "Мария"
        spouse shouldContain "Тестова"
        spouse shouldContain "Примерова"
        spouse shouldContain SampleData.SPOUSE_EGN
        // the stripper puts each value just before the label of its row
        spouse shouldContain "Personal number 1т. 6.5"
        spouse shouldContain "и двамата / both"
        home shouldContain "т. 3.1 Област"
        for (value in listOf("Тестова област", "Тестова община", "Тестоград", "9999", "ул. Пробна 7")) home shouldContain value
        text.contains("Данните не можаха") shouldBe false
        text.contains("променени след подготовката") shouldBe false
    }

    @Test
    fun `a number masked for a delegate prints as a blank line and no code, the names stay`() {
        val pdf = renderer.render(SampleData.preparation(SampleData.appendix10()), parties = SampleData.parties(masked = true))
        val (spouse, _) = appendix10(pdf)
        spouse shouldContain "Мария"
        spouse.contains("******") shouldBe false
        spouse.contains(SampleData.SPOUSE_EGN.takeLast(4) + " ") shouldBe false
        spouse shouldContain "............................т. 6.4"
        spouse shouldContain "Personal number ............................т. 6.5"
    }

    @Test
    fun `data of another case version are not printed, and filing not answering leaves blank lines with a note`() {
        val preparation = SampleData.preparation(SampleData.appendix10())
        val (changed, changedHome) = appendix10(renderer.render(preparation, parties = SampleData.parties(caseVersion = 4)))
        changed shouldContain "променени след подготовката"
        changed.contains("Мария") shouldBe false
        changedHome.contains("Тестоград") shouldBe false
        val (down, downHome) = appendix10(renderer.render(preparation, parties = null))
        down shouldContain "Данните не можаха да се прочетат"
        (Regex("[.]{28}").findAll(down).count() >= 6) shouldBe true
        downHome shouldContain "т. 3.5 Улица"
        downHome shouldContain "............................"
    }

    @Test
    fun `an Appendix 10 return without these reliefs, or no Appendix 10, prints neither block`() {
        val plain = flat(renderer.render(SampleData.preparation(), parties = SampleData.parties()))
        plain.contains("част V: съпруг") shouldBe false
        plain.contains("част VIII: адрес") shouldBe false
        val onlyHome =
            SampleData.computation(
                extra =
                    mapOf(
                        "appendices" to """["10"]""",
                        "reliefs" to """[{"key":"home_repair","claimed":"3000.00"}]""",
                        "rows" to SampleData.row("app10.home_repair.allowed", "Част VIII, т. 9", "Part VIII item 9", "3000.00"),
                    ),
            )
        val text = flat(renderer.render(SampleData.preparation(onlyHome), parties = SampleData.parties()))
        text.contains("част V: съпруг") shouldBe false
        text shouldContain "част VIII: адрес на жилището"
        val noClaim =
            SampleData.computation(
                extra =
                    mapOf(
                        "appendices" to """["10"]""",
                        "reliefs" to """[{"key":"mortgage_interest","claimed":"0.00","allowed":"0.00"}]""",
                        "rows" to SampleData.row("app10.donations.allowed", "Част IV, ред 7", "Part IV row 7", "10.00"),
                    ),
            )
        flat(renderer.render(SampleData.preparation(noClaim), parties = SampleData.parties())).contains("част V: съпруг") shouldBe false
    }

    @Test
    fun `the code of a personal number is told by checksum`() {
        PersonalNumbers.isEgn(SampleData.SPOUSE_EGN) shouldBe true
        PersonalNumbers.isLnch(SampleData.SPOUSE_EGN) shouldBe false
        PersonalNumbers.isEgn("1234567893") shouldBe false
        PersonalNumbers.isLnch("1234567893") shouldBe true
        PersonalNumbers.isEgn("9001150002") shouldBe false
        PersonalNumbers.isEgn("90011") shouldBe false
        PersonalNumbers.isEgn("90a1150001") shouldBe false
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
