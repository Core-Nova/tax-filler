package bg.taxfiller.accounting.service.vat

import bg.taxfiller.accounting.model.vat.EntryFields
import bg.taxfiller.accounting.model.vat.PeriodFigures
import bg.taxfiller.accounting.service.FieldErrors
import java.math.BigDecimal
import java.math.RoundingMode
import java.time.YearMonth

/**
 * The shape of what is typed into a ledger: lengths, codes and decimals with two places. Whether a document type, a
 * column or a sum is right is tax-engine's to say, so a draft can be saved while something is still wrong with it.
 */
object EntryRules {
    private const val DECIMALS = 2
    private const val INTEGER_DIGITS = 12
    private const val MAX_BRANCH = 9999
    private const val NUMBER_MAX = 40
    private const val TEXT_MAX = 200
    private const val CODE_MAX = 40
    private const val PARTNER_ID_MAX = 20
    private val TYPE = Regex("^[0-9A-Za-z]{1,4}$")
    private val COLUMN = Regex("^[0-9]{1,2}$")
    private val CELL = Regex("^[0-9]{2}$")

    /** [fields] as they are stored (texts trimmed, amounts with two places); 400 naming every field that does not fit. */
    fun checked(fields: EntryFields): EntryFields {
        val errors = FieldErrors()
        errors.require(TYPE.matches(fields.documentType), "documentType", "invalid")
        errors.require(fields.branch == null || fields.branch in 0..MAX_BRANCH, "branch", "invalid")
        length(errors, "documentNumber", fields.documentNumber, NUMBER_MAX)
        length(errors, "partnerId", fields.partnerId, PARTNER_ID_MAX)
        length(errors, "partnerName", fields.partnerName, TEXT_MAX)
        length(errors, "subject", fields.subject, TEXT_MAX)
        length(errors, "operationKind", fields.operationKind, CODE_MAX)
        length(errors, "expenseKind", fields.expenseKind, CODE_MAX)
        fields.amounts.forEach { (column, amount) ->
            errors.require(COLUMN.matches(column) && fits(amount), "amounts.${column.take(DECIMALS)}", "invalid")
        }
        errors.throwIfAny()
        return stored(fields)
    }

    /** The stored form of rows whose shape was checked elsewhere (tax-engine read or proposed them). */
    fun stored(fields: EntryFields): EntryFields =
        fields.copy(
            documentNumber = fields.documentNumber.trim(),
            partnerId = fields.partnerId.text(),
            partnerName = fields.partnerName.text(),
            subject = fields.subject.text(),
            operationKind = fields.operationKind.text(),
            expenseKind = fields.expenseKind.text(),
            amounts = fields.amounts.toSortedMap(compareBy({ it.length }, { it })).mapValues { (_, amount) -> twoPlaces(amount) },
        )

    /** The cells a person enters and the carried credit, checked and with two places. */
    fun cells(cells: Map<String, BigDecimal>): Map<String, BigDecimal> {
        val errors = FieldErrors()
        cells.forEach { (cell, amount) ->
            errors.require(CELL.matches(cell) && fits(amount), "enteredCells.${cell.take(DECIMALS)}", "invalid")
        }
        errors.throwIfAny()
        return cells.toSortedMap().mapValues { (_, amount) -> twoPlaces(amount) }
    }

    fun credit(amount: BigDecimal?): BigDecimal? {
        val errors = FieldErrors()
        errors.require(amount == null || (amount.signum() >= 0 && fits(amount)), "carriedCredit", "invalid")
        errors.throwIfAny()
        return amount?.let(::twoPlaces)
    }

    /** The month a carried credit arose in: earlier than [period], and nothing without a credit. */
    fun creditMonth(
        figures: PeriodFigures,
        period: YearMonth,
    ): YearMonth? {
        val month = figures.carriedCreditMonth.takeIf { figures.carriedCredit != null }
        val errors = FieldErrors()
        errors.require(month == null || month < period, "carriedCreditMonth", "invalid")
        errors.throwIfAny()
        return month
    }

    /** Never rounds: an amount with more than two places was refused before. */
    private fun twoPlaces(amount: BigDecimal): BigDecimal = amount.setScale(DECIMALS, RoundingMode.UNNECESSARY)

    private fun fits(amount: BigDecimal): Boolean {
        val plain = amount.stripTrailingZeros()
        return plain.scale() <= DECIMALS && plain.precision() - plain.scale() <= INTEGER_DIGITS
    }

    private fun String?.text(): String? = this?.trim()?.takeIf { it.isNotEmpty() }

    private fun length(
        errors: FieldErrors,
        field: String,
        text: String?,
        max: Int,
    ) = errors.require((text?.length ?: 0) <= max, field, "too_long")
}
