package bg.taxfiller.insights.mapper

import bg.taxfiller.insights.dto.ReportDto
import bg.taxfiller.insights.model.CsvFormat
import com.fasterxml.jackson.core.type.TypeReference
import com.fasterxml.jackson.databind.ObjectMapper
import java.io.Writer

/**
 * AF36: a report as CSV for a spreadsheet. UTF-8 with a byte order mark (Excel reads Cyrillic only with it), CRLF line
 * ends, a header of the row keys. A money value is two columns: `<key>` (the decimal text) and `<key>Currency`, so
 * currencies are never mixed in one column. Text is quoted when it holds the separator, a quote or a line break, and
 * a text cell that starts with `=`, `+`, `-`, `@`, a tab or a carriage return gets a leading `'` so that a
 * spreadsheet never runs it as a formula (CSV injection). A plain number (a count, an hours or amount string) is written as
 * it is, never prefixed, so a negative `daysLeft` stays a number. Rows hold ids and numbers, never names.
 */
class ReportCsvWriter(
    private val json: ObjectMapper,
) {
    fun write(
        out: Writer,
        report: ReportDto,
        format: CsvFormat,
    ) {
        out.write(BOM)
        val rows = report.rows.map(::flatten)
        val header = rows.flatMap { it.keys }.distinct()
        if (header.isNotEmpty()) {
            line(out, header, format)
            rows.forEach { row -> line(out, header.map { row[it] }, format) }
        }
        out.flush()
    }

    /** One row as ordered column to value; a nested `{amount, currency}` becomes two columns. */
    private fun flatten(row: Any): Map<String, Any?> {
        val values = json.convertValue(row, object : TypeReference<LinkedHashMap<String, Any?>>() {})
        val flat = LinkedHashMap<String, Any?>()
        values.forEach { (key, value) ->
            if (value is Map<*, *>) {
                flat[key] = value["amount"]
                flat["${key}Currency"] = value["currency"]
            } else {
                flat[key] = value
            }
        }
        return flat
    }

    private fun line(
        out: Writer,
        cells: List<Any?>,
        format: CsvFormat,
    ) {
        out.write(cells.joinToString(format.delimiter.toString()) { cell(it, format) })
        out.write(EOL)
    }

    /** One cell as text, safe to open in a spreadsheet. */
    fun cell(
        value: Any?,
        format: CsvFormat,
    ): String {
        val text = value?.toString() ?: return ""
        if (value is Number || NUMBER.matches(text)) return if (format.decimalComma) text.replace('.', ',') else text
        val safe = if (text.isNotEmpty() && text[0] in FORMULA_STARTS) "'$text" else text
        val quote = safe.any { it == format.delimiter || it == '"' || it == '\n' || it == '\r' }
        return if (quote) "\"${safe.replace("\"", "\"\"")}\"" else safe
    }

    companion object {
        /** U+FEFF: UTF-8 encodes it as EF BB BF, the mark Excel needs to read Cyrillic. Built from the code point so no tool strips it from the source. */
        val BOM: String = 0xFEFF.toChar().toString()
        private const val EOL = "\r\n"
        private val FORMULA_STARTS = setOf('=', '+', '-', '@', '\t', '\r')
        private val NUMBER = Regex("-?[0-9]+(\\.[0-9]+)?")
    }
}
