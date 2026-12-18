package bg.taxfiller.insights

import bg.taxfiller.insights.dto.ReportDto
import bg.taxfiller.insights.mapper.ReportCsvWriter
import bg.taxfiller.insights.model.CsvFormat
import com.fasterxml.jackson.databind.ObjectMapper
import io.kotest.matchers.shouldBe
import org.junit.jupiter.api.Test
import java.io.StringWriter
import java.time.Instant

/** AF36: how a cell is written: quoting, formula safety, Cyrillic, stable decimals. Synthetic text only. */
class ReportCsvWriterTest {
    private val writer = ReportCsvWriter(ObjectMapper())
    private val semicolon = CsvFormat(';', false)

    data class Row(
        val label: String,
        val count: Int,
        val hours: String,
    )

    private fun csv(
        rows: List<Row>,
        format: CsvFormat = semicolon,
    ): String {
        val out = StringWriter()
        writer.write(out, ReportDto("wip", Instant.EPOCH, null, null, rows, emptyMap()), format)
        return out.toString()
    }

    @Test
    fun `a cell that could run as a formula gets a leading quote, a number does not`() {
        writer.cell("=1+1", semicolon) shouldBe "'=1+1"
        writer.cell("+359", semicolon) shouldBe "'+359"
        writer.cell("-cmd|' /C calc'!A0", semicolon) shouldBe "'-cmd|' /C calc'!A0"
        writer.cell("@SUM(A1)", semicolon) shouldBe "'@SUM(A1)"
        writer.cell("\t=1", semicolon) shouldBe "'\t=1"
        writer.cell(-3, semicolon) shouldBe "-3"
        writer.cell("-12.50", semicolon) shouldBe "-12.50"
    }

    @Test
    fun `text with the separator, a quote or a line break is quoted and quotes are doubled`() {
        writer.cell("a;b", semicolon) shouldBe "\"a;b\""
        writer.cell("a;b", CsvFormat(',', false)) shouldBe "a;b"
        writer.cell("say \"hi\"", semicolon) shouldBe "\"say \"\"hi\"\"\""
        writer.cell("line\nbreak", semicolon) shouldBe "\"line\nbreak\""
        writer.cell("=a;b", semicolon) shouldBe "\"'=a;b\""
    }

    @Test
    fun `Cyrillic is kept as it is after the byte order mark, lines end in CRLF and decimals can use a comma`() {
        val text = csv(listOf(Row("Годишна данъчна декларация", 2, "1.50")), CsvFormat(';', true))
        text shouldBe ReportCsvWriter.BOM + "label;count;hours\r\nГодишна данъчна декларация;2;1,50\r\n"
    }

    @Test
    fun `no rows is only the byte order mark`() {
        csv(emptyList()) shouldBe ReportCsvWriter.BOM
    }
}
