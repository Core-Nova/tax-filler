package bg.taxfiller.engine.vat

import bg.taxfiller.engine.model.VatReturnInput
import io.kotest.matchers.collections.shouldBeEmpty
import io.kotest.matchers.collections.shouldContain
import io.kotest.matchers.collections.shouldContainExactlyInAnyOrder
import io.kotest.matchers.shouldBe
import org.junit.jupiter.api.Test

/** TX10: the files byte by byte (ППЗДДС, приложение № 12 and № 15) and what reading a damaged one says. */
class VatFileTest {
    private val month = VatFixtures.month(listOf(VatFixtures.sale()), listOf(VatFixtures.purchase()))

    private fun money(text: String) = text.padStart(15)

    @Test
    fun `the return record is the one of the ordinance`() {
        val line = VatFixtures.lines(VatFixtures.files(month).getValue("DEKLAR.TXT")).single()
        val zero = money("0.00")
        // the cells in the order of the record: 01 20 11 21 12 22 23 13 24 14-19 30 31 41 32 42 43 33 40 50 60 70 71 80 81 82
        val expected =
            "BG000000032".padEnd(15) + "Пример ООД".padEnd(50) + "202603" + "Примерка Примерова".padEnd(50) +
                "1".padStart(15) + "1".padStart(15) +
                money("100.00") + money("20.00") + money("100.00") + money("20.00") + zero.repeat(11) +
                zero + money("50.00") + money("10.00") + zero.repeat(3) + "0.00" +
                money("10.00") + money("10.00") + zero + zero + money("10.00") + zero.repeat(3)
        line shouldBe expected
        line.length shouldBe 590
    }

    @Test
    fun `the sales record is the one of the ordinance`() {
        val line = VatFixtures.lines(VatFixtures.files(month).getValue("PRODAGBI.TXT")).single()
        line shouldBe "BG000000032".padEnd(15) + "202603" + "   0" + "1".padStart(15) + "01" + "0000000101".padEnd(20) + "10/03/2026" +
            "BG000000018".padEnd(15) + "Клиент Пример ЕООД".padEnd(50) + "Стоки".padEnd(30) +
            money("100.00") + money("20.00") + money("100.00") + money("20.00") + money("0.00").repeat(13) + "  "
        line.length shouldBe 424
    }

    @Test
    fun `the purchase record is the one of the ordinance`() {
        val line = VatFixtures.lines(VatFixtures.files(month).getValue("POKUPKI.TXT")).single()
        line shouldBe "BG000000032".padEnd(15) + "202603" + "   0" + "1".padStart(15) + "01" + "0000000901".padEnd(20) + "10/03/2026" +
            "BG000000025".padEnd(15) + "Клиент Пример ЕООД".padEnd(50) + "Стоки".padEnd(30) +
            money("0.00") + money("50.00") + money("10.00") + money("0.00").repeat(4) + "  "
        line.length shouldBe 274
    }

    @Test
    fun `an empty ledger is a file without bytes, a left out purchase ledger one record of zeros and spaces`() {
        VatFixtures.files(VatFixtures.month()).getValue("POKUPKI.TXT").size shouldBe 0
        val reduced = VatFixtures.month().run { copy(registrant = registrant.copy(registrationKind = "services_eu")) }
        val line = VatFixtures.lines(VatFixtures.files(reduced).getValue("POKUPKI.TXT")).single()
        line.length shouldBe 274
        line.filterNot { it in " 0." }.shouldBeEmptyText()
        VatFixtures.read(VatFixtures.files(reduced)).purchases.shouldBeEmpty()
    }

    private fun String.shouldBeEmptyText() = this shouldBe ""

    @Test
    fun `a long name is cut with a warning, a sign outside the charset or a long number blocks`() {
        val long = VatFixtures.sale().copy(partnerName = "Я".repeat(60))
        VatFixtures.codes(VatFixtures.month(listOf(long))) shouldBe listOf("file.text_cut")
        VatFixtures.lines(VatFixtures.files(VatFixtures.month(listOf(long))).getValue("PRODAGBI.TXT")).single().length shouldBe 424
        VatFixtures.codes(VatFixtures.month(listOf(VatFixtures.sale().copy(subject = "日本")))) shouldBe listOf("file.charset")
        VatFixtures.codes(VatFixtures.month(listOf(VatFixtures.sale().copy(documentNumber = "0".repeat(21))))) shouldContain
            "file.field_length"
        VatFixtures.codes(VatFixtures.month(listOf(VatFixtures.sale().copy(documentNumber = "")))) shouldContain "file.required"
    }

    @Test
    fun `a file with a short record or a letter in an amount says where, and keeps the other records`() {
        val files = VatFixtures.files(month.copy(sales = listOf(VatFixtures.sale(1), VatFixtures.sale(2)))).toMutableMap()
        val lines = VatFixtures.lines(files.getValue("PRODAGBI.TXT"))
        files["PRODAGBI.TXT"] = (lines[0].dropLast(1) + "\r\n" + lines[1] + "\r\n").toByteArray(VatFixtures.cp1251)
        val short = VatFixtures.read(files)
        short.sales.map { it.number } shouldBe listOf(2)
        short.findings.first { it.code == "file.record_length" }.run { file to row } shouldBe ("PRODAGBI.TXT" to 1)

        files["PRODAGBI.TXT"] = (lines[0].replaceFirst("100.00", "1x0.00") + "\r\n").toByteArray(VatFixtures.cp1251)
        VatFixtures
            .read(files)
            .findings
            .first { it.code == "file.field_format" }
            .column shouldBe "02-10"
    }

    @Test
    fun `cells, counts, month and package are checked against each other`() {
        val files = VatFixtures.files(month)
        VatFixtures.read(files).findings.shouldBeEmpty()

        VatFixtures.read(files - "POKUPKI.TXT").findings.map { it.code to it.file } shouldBe listOf("file.package" to "POKUPKI.TXT")

        val other = VatFixtures.files(april(month))
        VatFixtures.read(files + ("POKUPKI.TXT" to other.getValue("POKUPKI.TXT"))).findings.map { it.code } shouldBe listOf("file.package")

        val more = VatFixtures.files(month.copy(sales = listOf(VatFixtures.sale(1), VatFixtures.sale(2))))
        VatFixtures.read(files + ("PRODAGBI.TXT" to more.getValue("PRODAGBI.TXT"))).findings.map {
            it.code to (it.cell ?: it.ledger?.name)
        } shouldContainExactlyInAnyOrder
            listOf("01", "20", "11", "21", "50").map { "return.ledger_sums" to it } + listOf("return.counts" to "SALES")
    }

    @Test
    fun `a file of an earlier year is read with the same layout`() {
        val old =
            VatFixtures.files(month).mapValues { (_, bytes) ->
                bytes.toString(VatFixtures.cp1251).replace("202603", "202403").toByteArray(VatFixtures.cp1251)
            }
        VatFixtures.read(old).period shouldBe "2024-03"
    }

    private fun april(input: VatReturnInput) = input.copy(period = "2026-04")
}
