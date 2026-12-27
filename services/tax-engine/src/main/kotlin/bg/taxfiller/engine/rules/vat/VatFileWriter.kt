package bg.taxfiller.engine.rules.vat

import java.nio.charset.Charset

/** One file as bytes. */
class VatFileBytes(
    val name: String,
    val records: Int,
    val content: ByteArray,
)

/** Writes the files of a month without blocking findings: fixed width, the pack's charset, CR LF after every record. */
class VatFileWriter(
    private val pack: VatPack,
) {
    fun write(checked: VatChecked): List<VatFileBytes> {
        val charset = Charset.forName(pack.files.charset)
        return checked.records.map { file ->
            val text = file.records.joinToString("") { record(it) + LINE_END }
            VatFileBytes(file.file.name, file.records.size, text.toByteArray(charset))
        }
    }

    private fun record(record: VatRecord): String {
        val line = record.def.fields.joinToString("") { VatFields.padded(it, record.values[it.value]) }
        check(line.length == record.def.length) { "a ${record.def.record} record of ${line.length} characters, not ${record.def.length}" }
        return line
    }

    private companion object {
        const val LINE_END = "\r\n"
    }
}
