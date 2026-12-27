package bg.taxfiller.engine.rules.vat

import bg.taxfiller.engine.model.Amounts
import bg.taxfiller.engine.model.VatFinding
import java.math.BigDecimal
import java.nio.charset.Charset
import java.time.LocalDate
import java.time.YearMonth
import java.time.format.DateTimeFormatter
import java.time.format.DateTimeParseException
import java.time.format.ResolverStyle

/**
 * One field of a fixed-width record, both ways (приложение № 12 and № 15): text is left-aligned, numbers and amounts
 * right-aligned with spaces before them, dates `дд/мм/гггг`, periods `ггггмм` or `мм/гггг`.
 */
internal object VatFields {
    private val DATE = DateTimeFormatter.ofPattern("dd/MM/uuuu").withResolverStyle(ResolverStyle.STRICT)
    private val PERIOD = DateTimeFormatter.ofPattern("uuuuMM")
    private val PERIOD_SLASH = DateTimeFormatter.ofPattern("MM/uuuu")
    private val AMOUNT = Regex("^-?[0-9]+([.][0-9]{1,2})?$")
    private val DIGITS = Regex("^[0-9]+$")

    /** The value as text, not padded or cut; empty for a value that is not there. */
    fun text(
        field: VatFieldDef,
        value: Any?,
    ): String =
        when (value) {
            null -> ""
            is BigDecimal ->
                if (field.type ==
                    VatFieldType.NUMBER
                ) {
                    value.toBigInteger().toString()
                } else {
                    Amounts.round(value).toPlainString()
                }
            is LocalDate -> DATE.format(value)
            is YearMonth -> (if (field.type == VatFieldType.PERIOD) PERIOD else PERIOD_SLASH).format(value)
            else -> value.toString().trim()
        }

    /** The field at its exact length. */
    fun padded(
        field: VatFieldDef,
        value: Any?,
    ): String {
        val text = text(field, value).take(field.length)
        val right = field.type == VatFieldType.NUMBER || field.type == VatFieldType.AMOUNT
        return if (right) text.padStart(field.length) else text.padEnd(field.length)
    }

    /** Whether [text] has the characters its type allows (texts are checked against the charset instead). */
    fun wellFormed(
        field: VatFieldDef,
        text: String,
    ): Boolean = field.type != VatFieldType.NUMBER || text.isEmpty() || DIGITS.matches(text)

    /** What a field of a file holds: null when empty. Throws [IllegalArgumentException] when it cannot be read. */
    fun read(
        field: VatFieldDef,
        raw: String,
    ): Any? {
        val text = raw.trim()
        if (text.isEmpty()) return null
        return try {
            when (field.type) {
                VatFieldType.TEXT -> text
                VatFieldType.NUMBER -> text.toInt()
                VatFieldType.AMOUNT -> amount(text)
                VatFieldType.DATE -> if (text.filterNot { it == ' ' } == "//") null else LocalDate.parse(text, DATE)
                VatFieldType.PERIOD -> YearMonth.parse(text, PERIOD)
                VatFieldType.PERIOD_SLASH -> YearMonth.parse(text, PERIOD_SLASH)
            }
        } catch (e: DateTimeParseException) {
            throw IllegalArgumentException("not a date of the file", e)
        }
    }

    /** The ordinance prints a negative amount as `- 200.00`; other programs may write it so. */
    private fun amount(text: String): BigDecimal {
        val plain = text.filterNot { it == ' ' }
        require(AMOUNT.matches(plain)) { "not an amount" }
        return BigDecimal(plain).setScale(Amounts.SCALE)
    }
}

/** What can be written: obligatory fields, lengths and characters of every record of the month's files. */
internal class VatFieldCheck : VatCheck {
    override fun check(checked: VatChecked): List<VatFinding> {
        val charset = Charset.forName(checked.pack.files.charset)
        return checked.records
            .flatMap { it.records }
            .filterNot { it.leftOut }
            .flatMap { record -> record.def.fields.flatMap { field(checked.pack, charset, record, it) } }
            .distinct()
    }

    private fun field(
        pack: VatPack,
        charset: Charset,
        record: VatRecord,
        field: VatFieldDef,
    ): List<VatFinding> {
        val text = VatFields.text(field, record.values[field.value])
        val long = text.length > field.length
        val codes =
            listOfNotNull(
                VatRules.FILE_REQUIRED.takeIf { field.required && text.isEmpty() },
                VatRules.FILE_CHARSET.takeIf { text.any { it < ' ' } || !charset.newEncoder().canEncode(text) },
                VatRules.FILE_FIELD_LENGTH.takeIf { long && !field.cut },
                VatRules.FILE_TEXT_CUT.takeIf { long && field.cut },
                VatRules.FILE_FIELD_FORMAT.takeIf { !VatFields.wellFormed(field, text) },
            )
        val place =
            record.place.copy(
                column = column(pack, record, field),
                cell = field.value.takeIf { it.startsWith(CELL) }?.removePrefix(CELL),
            )
        return codes.map { pack.finding(it, place) }
    }

    private fun column(
        pack: VatPack,
        record: VatRecord,
        field: VatFieldDef,
    ): String? =
        record.place.ledger
            ?.let(pack::ledger)
            ?.columns
            ?.firstOrNull { it.field == field.field }
            ?.column

    private companion object {
        const val CELL = "cell:"
    }
}
