package bg.taxfiller.accounting.service.corporate

import bg.taxfiller.accounting.model.corporate.Adjustment
import bg.taxfiller.accounting.model.corporate.AdvancesMade
import bg.taxfiller.accounting.model.corporate.Asset
import bg.taxfiller.accounting.model.corporate.CorporateInputs
import bg.taxfiller.accounting.model.corporate.DebtInterest
import bg.taxfiller.accounting.model.corporate.ExpenseTax
import bg.taxfiller.accounting.model.corporate.PersonalUse
import bg.taxfiller.accounting.model.corporate.Statements
import bg.taxfiller.accounting.service.FieldErrors
import java.math.BigDecimal
import java.math.RoundingMode

/**
 * The shape of what is entered for a tax year: amounts with two places that are not negative, codes, lengths and names
 * that are not used twice. Whether a code, a rate or a year is right is tax-engine's to say. The checked value is stored.
 */
@Suppress("TooManyFunctions") // one short check per part of the year
object CorporateRules {
    private const val DECIMALS = 2
    private const val INTEGER_DIGITS = 12
    private const val TEXT_MAX = 200
    private const val LIST_MAX = 1000
    private const val LIFE_MAX = 100
    private const val PERSON_MONTHS_MAX = 1_000_000
    private const val PERCENT_DECIMALS = 4
    private val MONTHS = 0..Asset.YEAR
    private val YEARS = 2000..2100
    private val PERCENT = BigDecimal.ZERO..BigDecimal("100")
    private val CODE = Regex("^[A-Za-z0-9_]{1,40}$")

    fun taxYear(year: Int): Int {
        val errors = FieldErrors()
        errors.require(year in YEARS, "taxYear", "invalid")
        errors.throwIfAny()
        return year
    }

    fun inputs(data: CorporateInputs): CorporateInputs {
        val errors = FieldErrors()
        val check = Check(errors)
        val lists =
            listOf(
                "adjustments" to data.adjustments,
                "assets" to data.assets,
                "donations" to data.donations,
                "losses" to data.losses,
                "openDifferences" to data.openDifferences,
                "expenseTax.social" to data.expenseTax?.social.orEmpty(),
                "expenseTax.personalUse" to data.expenseTax?.personalUse.orEmpty(),
            )
        lists.forEach { (field, list) -> errors.require(list.size <= LIST_MAX, field, "too_many") }
        check.code("entityKind", data.entityKind)
        val checked =
            CorporateInputs(
                entityKind = data.entityKind,
                statements = data.statements?.let { statements(check, it) },
                adjustments = data.adjustments.mapIndexed { i, it -> adjustment(check, "adjustments[$i]", it) },
                assets = data.assets.mapIndexed { i, it -> asset(check, "assets[$i]", it) },
                otherDepreciation = check.amount("otherDepreciation", data.otherDepreciation),
                donations =
                    data.donations.mapIndexed { i, it ->
                        check.code("donations[$i].kind", it.kind)
                        it.copy(amount = check.amount("donations[$i].amount", it.amount), ref = check.text("donations[$i].ref", it.ref))
                    },
                interest = data.interest?.let { interest(check, it) },
                losses =
                    data.losses.mapIndexed { i, it ->
                        errors.require(it.year in YEARS, "losses[$i].year", "invalid")
                        it.copy(amount = check.amount("losses[$i].amount", it.amount), used = check.amount("losses[$i].used", it.used))
                    },
                openDifferences =
                    data.openDifferences.mapIndexed { i, it ->
                        check.code("openDifferences[$i].code", it.code)
                        it.copy(amount = check.amount("openDifferences[$i].amount", it.amount))
                    },
                expenseTax = data.expenseTax?.let { expenseTax(check, it) },
                advances = data.advances?.let { advances(check, it) },
                relief = check.amount("relief", data.relief),
            )
        once(errors, checked)
        errors.throwIfAny()
        return checked
    }

    /** What may be there once only: an asset's name, a loss of a year, an open difference of a kind. */
    private fun once(
        errors: FieldErrors,
        data: CorporateInputs,
    ) {
        errors.require(data.assets.distinctBy { it.ref }.size == data.assets.size, "assets", "duplicate")
        errors.require(data.losses.distinctBy { it.year to it.foreign }.size == data.losses.size, "losses", "duplicate")
        errors.require(data.openDifferences.distinctBy { it.code }.size == data.openDifferences.size, "openDifferences", "duplicate")
    }

    private fun statements(
        check: Check,
        it: Statements,
    ) = Statements(
        income = check.amount("statements.income", it.income),
        expenses = check.amount("statements.expenses", it.expenses),
        netSales = check.optional("statements.netSales", it.netSales),
        separateIncome = check.amount("statements.separateIncome", it.separateIncome),
        separateExpenses = check.amount("statements.separateExpenses", it.separateExpenses),
    )

    private fun adjustment(
        check: Check,
        field: String,
        it: Adjustment,
    ): Adjustment {
        check.code("$field.code", it.code)
        check.errors.require(it.direction in Adjustment.DIRECTIONS, "$field.direction", "invalid")
        return it.copy(amount = check.amount("$field.amount", it.amount), ref = check.text("$field.ref", it.ref))
    }

    private fun asset(
        check: Check,
        field: String,
        it: Asset,
    ): Asset {
        check.code("$field.category", it.category)
        it.option?.let { option -> check.code("$field.option", option) }
        check.errors.require(it.ref.isNotBlank(), "$field.ref", "required")
        check.errors.require(it.months in MONTHS, "$field.months", "invalid")
        check.errors.require(it.limitedYears == null || it.limitedYears in 1..LIFE_MAX, "$field.limitedYears", "invalid")
        return it.copy(
            ref = check.text("$field.ref", it.ref).orEmpty(),
            taxValue = check.amount("$field.taxValue", it.taxValue),
            accumulated = check.amount("$field.accumulated", it.accumulated),
            accounting = check.amount("$field.accounting", it.accounting),
            percent = check.percent("$field.percent", it.percent),
        )
    }

    private fun interest(
        check: Check,
        it: DebtInterest,
    ): DebtInterest {
        check.errors.require(it.allExpense == null || it.allExpense >= it.expense, "interest.allExpense", "invalid")
        return DebtInterest(
            expense = check.amount("interest.expense", it.expense),
            income = check.amount("interest.income", it.income),
            averageDebt = check.optional("interest.averageDebt", it.averageDebt),
            // equity can be negative: that is when the rule matters most
            averageEquity = it.averageEquity?.let { equity -> check.signed("interest.averageEquity", equity) },
            allExpense = check.optional("interest.allExpense", it.allExpense),
        )
    }

    private fun expenseTax(
        check: Check,
        data: ExpenseTax,
    ): ExpenseTax =
        data.copy(
            representative = check.amount("expenseTax.representative", data.representative),
            social =
                data.social.mapIndexed { i, it ->
                    val field = "expenseTax.social[$i]"
                    check.code("$field.kind", it.kind)
                    check.errors.require(it.personMonths in 0..PERSON_MONTHS_MAX, "$field.personMonths", "invalid")
                    it.copy(amount = check.amount("$field.amount", it.amount), ref = check.text("$field.ref", it.ref))
                },
            personalUse = data.personalUse.mapIndexed { i, it -> personalUse(check, "expenseTax.personalUse[$i]", it) },
        )

    private fun personalUse(
        check: Check,
        field: String,
        it: PersonalUse,
    ): PersonalUse {
        check.code("$field.kind", it.kind)
        check.errors.require(it.method in PersonalUse.METHODS, "$field.method", "invalid")
        check.errors.require(it.privateUnits == null || it.privateUnits >= 0, "$field.privateUnits", "invalid")
        check.errors.require(it.totalUnits == null || it.totalUnits >= 0, "$field.totalUnits", "invalid")
        return it.copy(cost = check.amount("$field.cost", it.cost), ref = check.text("$field.ref", it.ref))
    }

    private fun advances(
        check: Check,
        it: AdvancesMade,
    ): AdvancesMade {
        check.errors.require(it.kind in AdvancesMade.KINDS, "advances.kind", "invalid")
        return it.copy(
            declared = check.amount("advances.declared", it.declared),
            paid = check.amount("advances.paid", it.paid),
            yearlyInterestPercent = check.percent("advances.yearlyInterestPercent", it.yearlyInterestPercent),
        )
    }

    /** One value at a time: says what is wrong with it by its field and answers it in the stored form. */
    private class Check(
        val errors: FieldErrors,
    ) {
        fun amount(
            field: String,
            value: BigDecimal,
        ): BigDecimal {
            errors.require(value.signum() >= 0, field, "negative")
            return signed(field, value)
        }

        fun optional(
            field: String,
            value: BigDecimal?,
        ): BigDecimal? = value?.let { amount(field, it) }

        fun signed(
            field: String,
            value: BigDecimal,
        ): BigDecimal {
            val plain = value.stripTrailingZeros()
            val fits = plain.scale() <= DECIMALS && plain.precision() - plain.scale() <= INTEGER_DIGITS
            errors.require(fits, field, "invalid")
            return if (fits) plain.setScale(DECIMALS, RoundingMode.UNNECESSARY) else BigDecimal.ZERO
        }

        fun percent(
            field: String,
            value: BigDecimal?,
        ): BigDecimal? {
            errors.require(value == null || (value in PERCENT && value.stripTrailingZeros().scale() <= PERCENT_DECIMALS), field, "invalid")
            return value
        }

        fun code(
            field: String,
            value: String,
        ) = errors.require(CODE.matches(value), field, "invalid")

        fun text(
            field: String,
            value: String?,
        ): String? {
            val text = value?.trim()?.ifEmpty { null }
            errors.require(text == null || text.length <= TEXT_MAX, field, "too_long")
            return text
        }
    }
}
