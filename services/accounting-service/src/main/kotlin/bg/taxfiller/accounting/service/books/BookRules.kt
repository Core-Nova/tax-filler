package bg.taxfiller.accounting.service.books

import bg.taxfiller.accounting.model.ValidationFailedException
import bg.taxfiller.accounting.model.books.EntryDocument
import bg.taxfiller.accounting.model.books.EntryInput
import bg.taxfiller.accounting.model.books.JournalLine
import bg.taxfiller.accounting.service.FieldErrors
import java.math.BigDecimal
import java.math.RoundingMode
import java.time.LocalDate
import java.time.Month
import java.time.YearMonth

/** The shape of what is entered in the books: account numbers, texts, and lines that balance to the cent. */
object BookRules {
    /** The numbers document-service's journal import takes, so a chart serves both. */
    val CODE = Regex("^[A-Za-z0-9][A-Za-z0-9./-]{0,31}$")
    val CURRENCY = Regex("^[A-Z]{3}$")

    private val YEARS = 1990..2999
    private const val DECIMALS = 2
    private const val INTEGER_DIGITS = 12
    private const val LINES_MIN = 2
    private const val LINES_MAX = 500
    private const val TEXT_MAX = 500
    private const val SHORT_MAX = 100

    /** Checks an entry a person typed; the answer is what is stored. */
    fun entry(input: EntryInput): EntryInput {
        val errors = FieldErrors()
        errors.require(input.description.isNotBlank(), "description", "required")
        errors.require(input.description.length <= TEXT_MAX, "description", "too_long")
        document(errors, input.document)
        errors.require(input.lines.size >= LINES_MIN, "lines", "required")
        errors.require(input.lines.size <= LINES_MAX, "lines", "too_many")
        input.lines.forEachIndexed { i, line -> line(errors, "lines[$i]", line) }
        errors.throwIfAny()
        val lines = input.lines.map(::stored)
        if (!balanced(lines)) throw ValidationFailedException("lines", "unbalanced")
        return input.copy(description = input.description.trim(), lines = lines)
    }

    fun balanced(lines: List<JournalLine>): Boolean = lines.sumOf { it.debit }.compareTo(lines.sumOf { it.credit }) == 0

    private fun document(
        errors: FieldErrors,
        document: EntryDocument?,
    ) {
        errors.require((document?.type?.length ?: 0) <= SHORT_MAX, "document.type", "too_long")
        errors.require((document?.number?.length ?: 0) <= SHORT_MAX, "document.number", "too_long")
    }

    private fun line(
        errors: FieldErrors,
        path: String,
        line: JournalLine,
    ) {
        errors.require(amount(line.debit), "$path.debit", "invalid")
        errors.require(amount(line.credit), "$path.credit", "invalid")
        errors.require((line.debit.signum() == 0) != (line.credit.signum() == 0), path, "one_side")
        errors.require((line.partnerId?.length ?: 0) <= SHORT_MAX, "$path.partnerId", "too_long")
        errors.require((line.partnerName?.length ?: 0) <= TEXT_MAX, "$path.partnerName", "too_long")
        errors.require((line.note?.length ?: 0) <= TEXT_MAX, "$path.note", "too_long")
        errors.require(line.currency == null || CURRENCY.matches(line.currency), "$path.currency", "invalid")
        errors.require(line.currencyAmount == null || fits(line.currencyAmount), "$path.currencyAmount", "invalid")
    }

    private fun amount(value: BigDecimal) = value.signum() >= 0 && fits(value)

    /** At most two places and twelve digits before them: nothing is rounded here. */
    fun fits(value: BigDecimal): Boolean {
        val plain = value.stripTrailingZeros()
        return plain.scale() <= DECIMALS && plain.precision() - plain.scale() <= INTEGER_DIGITS
    }

    private fun stored(line: JournalLine) =
        line.copy(
            accountCode = null,
            debit = money(line.debit),
            credit = money(line.credit),
            partnerId = line.partnerId?.trim()?.ifEmpty { null },
            partnerName = line.partnerName?.trim()?.ifEmpty { null },
            note = line.note?.trim()?.ifEmpty { null },
            currencyAmount = line.currencyAmount?.let(::money),
        )

    fun money(value: BigDecimal): BigDecimal = value.setScale(DECIMALS, RoundingMode.UNNECESSARY)

    /** A month in `YYYY-MM`; 400 on [field] otherwise. */
    fun month(
        text: String?,
        field: String,
    ): YearMonth {
        if (text.isNullOrBlank()) throw ValidationFailedException(field, "required")
        return runCatching { YearMonth.parse(text) }.getOrNull() ?: throw ValidationFailedException(field, "invalid")
    }

    /** The last month of [year]; 400 on `year` outside a sensible range. */
    fun yearEnd(year: Int): YearMonth {
        if (year !in YEARS) throw ValidationFailedException("year", "invalid")
        return YearMonth.of(year, Month.DECEMBER)
    }

    /** A day in `YYYY-MM-DD`; 400 on [field] otherwise. */
    fun day(
        text: String?,
        field: String,
    ): LocalDate {
        if (text.isNullOrBlank()) throw ValidationFailedException(field, "required")
        return runCatching { LocalDate.parse(text) }.getOrNull() ?: throw ValidationFailedException(field, "invalid")
    }
}
