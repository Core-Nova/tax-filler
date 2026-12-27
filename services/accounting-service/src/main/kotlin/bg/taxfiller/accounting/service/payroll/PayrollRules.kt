package bg.taxfiller.accounting.service.payroll

import bg.taxfiller.accounting.model.payroll.CivilPayment
import bg.taxfiller.accounting.model.payroll.ContractTerms
import bg.taxfiller.accounting.model.payroll.EmploymentContract
import bg.taxfiller.accounting.model.payroll.KindAmount
import bg.taxfiller.accounting.model.payroll.PayrollAbsence
import bg.taxfiller.accounting.model.payroll.PayrollPerson
import bg.taxfiller.accounting.model.payroll.RunFigures
import bg.taxfiller.accounting.model.payroll.RunInput
import bg.taxfiller.accounting.service.FieldErrors
import java.math.BigDecimal
import java.math.RoundingMode
import java.time.LocalDate
import java.time.Period
import java.time.YearMonth

/**
 * The shape of what is entered for payroll: lengths, codes, days in order and decimals with two places. Whether a code,
 * an hour or an amount is right for the month is tax-engine's to say. The checked value is what is stored.
 */
@Suppress("TooManyFunctions") // one short check per record and its parts
object PayrollRules {
    private const val DECIMALS = 2
    private const val INTEGER_DIGITS = 12
    private const val NAME_MAX = 100
    private const val NUMBER_MAX = 40
    private const val TEXT_MAX = 200
    private const val NOTES_MAX = 1000
    private const val LIST_MAX = 200
    private const val DAYS_MAX = 31
    private const val HOURS_MAX = 744
    private const val YEAR_MONTHS = 12
    private const val LONGEST_ABSENCE_YEARS = 5L
    private val CATEGORIES = 1..3
    private val DAY_HOURS = BigDecimal.ZERO..BigDecimal("24")
    private val PERCENT = BigDecimal.ZERO..BigDecimal("100")
    private val IDENTIFIER = Regex("^[0-9]{10}$")
    private val CODE = Regex("^[A-Za-z0-9_]{1,40}$")
    private val TWO_DIGITS = Regex("^[0-9]{2}$")
    private val FOUR_DIGITS = Regex("^[0-9]{4}$")
    private val POSITION = Regex("^[0-9]{4,8}$")

    fun person(data: PayrollPerson): PayrollPerson {
        val errors = FieldErrors()
        listOf("firstName" to data.firstName, "lastName" to data.lastName).forEach { (field, name) ->
            errors.require(name.isNotBlank(), field, "required")
            length(errors, field, name, NAME_MAX)
        }
        length(errors, "middleName", data.middleName, NAME_MAX)
        length(errors, "notes", data.notes, NOTES_MAX)
        errors.require(data.birthGroup in PayrollPerson.BIRTH_GROUPS, "birthGroup", "invalid")
        val identifier = data.identifier.text()
        errors.require(identifier == null || IDENTIFIER.matches(identifier), "identifier", "invalid")
        errors.require(data.identifierKind == null || data.identifierKind in PayrollPerson.IDENTIFIER_KINDS, "identifierKind", "invalid")
        errors.require(identifier == null || data.identifierKind != null, "identifierKind", "required")
        errors.throwIfAny()
        return data.copy(
            firstName = data.firstName.trim(),
            middleName = data.middleName.text(),
            lastName = data.lastName.trim(),
            identifier = identifier,
            notes = data.notes.text(),
        )
    }

    fun contract(data: EmploymentContract): EmploymentContract {
        val errors = FieldErrors()
        errors.require(data.number.isNotBlank(), "number", "required")
        length(errors, "number", data.number, NUMBER_MAX)
        errors.require(data.endedOn?.isBefore(data.startedOn) != true, "endedOn", "before_start")
        errors.require(data.terms.isNotEmpty(), "terms", "required")
        errors.require(data.terms.size <= LIST_MAX, "terms", "too_many")
        errors.require(
            data.terms
                .map { it.from }
                .distinct()
                .size == data.terms.size,
            "terms",
            "duplicate_day",
        )
        val first = data.terms.minOfOrNull { it.from }
        errors.require(first == null || !first.isAfter(data.startedOn), "terms", "after_start")
        data.terms.forEachIndexed { i, it -> terms(errors, "terms[$i]", it) }
        errors.throwIfAny()
        return data.copy(number = data.number.trim(), terms = data.terms.sortedBy { it.from }.map(::stored))
    }

    private fun terms(
        errors: FieldErrors,
        at: String,
        value: ContractTerms,
    ) {
        amount(errors, "$at.basicPay", value.basicPay)
        listOf("statutoryDailyHours" to value.statutoryDailyHours, "agreedDailyHours" to value.agreedDailyHours).forEach { (field, hours) ->
            errors.require(hours in DAY_HOURS && places(hours) <= DECIMALS, "$at.$field", "invalid")
        }
        errors.require(CODE.matches(value.insuredKind), "$at.insuredKind", "invalid")
        errors.require(value.category in CATEGORIES, "$at.category", "invalid")
        errors.require((value.floorRow ?: 0) >= 0, "$at.floorRow", "invalid")
        errors.require((value.professionGroup ?: 0) >= 0, "$at.professionGroup", "invalid")
        matches(errors, "$at.accidentActivity", value.accidentActivity, TWO_DIGITS)
        matches(errors, "$at.positionCode", value.positionCode, POSITION)
        matches(errors, "$at.personActivity", value.personActivity, FOUR_DIGITS)
        length(errors, "$at.agreementNumber", value.agreementNumber, NUMBER_MAX)
        length(errors, "$at.positionName", value.positionName, TEXT_MAX)
        val percent = value.seniorityPercent
        errors.require(percent == null || (percent in PERCENT && places(percent) <= DECIMALS), "$at.seniorityPercent", "invalid")
    }

    private fun stored(terms: ContractTerms) =
        terms.copy(
            basicPay = twoPlaces(terms.basicPay),
            agreementNumber = terms.agreementNumber.text(),
            positionName = terms.positionName.text(),
        )

    fun absence(data: PayrollAbsence): PayrollAbsence {
        val errors = FieldErrors()
        errors.require(CODE.matches(data.kind), "kind", "invalid")
        errors.require(!data.to.isBefore(data.from), "to", "before_from")
        errors.require(data.to.isBefore(data.from.plusYears(LONGEST_ABSENCE_YEARS)), "to", "too_long")
        data.dailyPay?.let { amount(errors, "dailyPay", it) }
        errors.throwIfAny()
        return data.copy(dailyPay = data.dailyPay?.let(::twoPlaces))
    }

    fun civil(data: CivilPayment): CivilPayment {
        val errors = FieldErrors()
        errors.require(CODE.matches(data.kind), "kind", "invalid")
        amount(errors, "amount", data.amount)
        errors.require(data.amount.signum() != 0, "amount", "invalid")
        errors.require((data.days ?: 0) in 0..DAYS_MAX, "days", "invalid")
        length(errors, "contractNumber", data.contractNumber, NUMBER_MAX)
        errors.throwIfAny()
        return data.copy(amount = twoPlaces(data.amount), contractNumber = data.contractNumber.text())
    }

    fun input(data: RunInput): RunInput {
        val errors = FieldErrors()
        errors.require(data.items.size <= LIST_MAX, "items", "too_many")
        errors.require(data.deductions.size <= LIST_MAX, "deductions", "too_many")
        data.items.forEachIndexed { i, it -> kindAmount(errors, "items[$i]", it) }
        data.deductions.forEachIndexed { i, it -> kindAmount(errors, "deductions[$i]", it) }
        listOf("insurableElsewhere" to data.insurableElsewhere, "garnishmentLimit" to data.garnishmentLimit).forEach { (field, value) ->
            value?.let { amount(errors, field, it) }
        }
        errors.require((data.daysWorked ?: 0) in 0..DAYS_MAX, "daysWorked", "invalid")
        listOf("hoursWorked" to data.hoursWorked, "overtimeHours" to data.overtimeHours).forEach { (field, hours) ->
            errors.require((hours ?: 0) in 0..HOURS_MAX, field, "invalid")
        }
        val months = data.averagingMonths
        val order = data.averagingOrder
        errors.require(months == null || months in 1..YEAR_MONTHS, "averagingMonths", "invalid")
        errors.require((months == null) == (order == null) && (order == null || order in 1..(months ?: 0)), "averagingOrder", "invalid")
        errors.require(data.unpaidDaysBefore >= 0, "unpaidDaysBefore", "invalid")
        errors.require((data.leaveBalance ?: 0) >= 0, "leaveBalance", "invalid")
        errors.throwIfAny()
        return data.copy(
            items = data.items.map { it.copy(amount = twoPlaces(it.amount), consent = false) },
            deductions = data.deductions.map { it.copy(amount = twoPlaces(it.amount)) },
            insurableElsewhere = data.insurableElsewhere?.let(::twoPlaces),
            garnishmentLimit = data.garnishmentLimit?.let(::twoPlaces),
        )
    }

    fun figures(
        data: RunFigures,
        month: YearMonth,
    ): RunFigures {
        val errors = FieldErrors()
        errors.require(data.paidIn?.isBefore(month) != true, "paidIn", "before_month")
        errors.require(data.taxPaid.size <= YEAR_MONTHS, "taxPaid", "too_many")
        errors.require(
            data.taxPaid
                .map { it.month }
                .distinct()
                .size == data.taxPaid.size,
            "taxPaid",
            "duplicate_month",
        )
        data.taxPaid.forEachIndexed { i, it ->
            amount(errors, "taxPaid[$i].withheld", it.withheld)
            it.advance?.let { advance -> amount(errors, "taxPaid[$i].advance", advance) }
        }
        errors.throwIfAny()
        return data.copy(
            taxPaid = data.taxPaid.map { it.copy(withheld = twoPlaces(it.withheld), advance = it.advance?.let(::twoPlaces)) },
        )
    }

    /** Full years from [since] to the first day of [month]: the service a month's supplement for seniority counts. */
    fun fullYears(
        since: LocalDate?,
        month: YearMonth,
    ): Int? = since?.let { Period.between(it, month.atDay(1)).years.coerceAtLeast(0) }

    private fun kindAmount(
        errors: FieldErrors,
        at: String,
        value: KindAmount,
    ) {
        errors.require(CODE.matches(value.kind), "$at.kind", "invalid")
        amount(errors, "$at.amount", value.amount)
    }

    private fun amount(
        errors: FieldErrors,
        field: String,
        value: BigDecimal,
    ) {
        val plain = value.stripTrailingZeros()
        val fits = plain.scale() <= DECIMALS && plain.precision() - plain.scale() <= INTEGER_DIGITS
        errors.require(value.signum() >= 0 && fits, field, "invalid")
    }

    private fun matches(
        errors: FieldErrors,
        field: String,
        text: String?,
        shape: Regex,
    ) = errors.require(text == null || shape.matches(text), field, "invalid")

    private fun length(
        errors: FieldErrors,
        field: String,
        text: String?,
        max: Int,
    ) = errors.require((text?.length ?: 0) <= max, field, "too_long")

    private fun places(value: BigDecimal): Int = value.stripTrailingZeros().scale()

    /** Never rounds: an amount with more than two places was refused before. */
    private fun twoPlaces(amount: BigDecimal): BigDecimal = amount.setScale(DECIMALS, RoundingMode.UNNECESSARY)

    private fun String?.text(): String? = this?.trim()?.takeIf { it.isNotEmpty() }
}
