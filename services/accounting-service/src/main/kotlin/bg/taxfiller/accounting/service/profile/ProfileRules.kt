package bg.taxfiller.accounting.service.profile

import bg.taxfiller.accounting.model.profile.Branch
import bg.taxfiller.accounting.model.profile.CompanyYear
import bg.taxfiller.accounting.model.profile.CreditCoefficient
import bg.taxfiller.accounting.model.profile.Dated
import bg.taxfiller.accounting.model.profile.ProfileData
import bg.taxfiller.accounting.model.profile.Representative
import bg.taxfiller.accounting.model.profile.VatRegistration
import bg.taxfiller.accounting.model.profile.VatSettings
import bg.taxfiller.accounting.service.FieldErrors
import java.math.BigDecimal

/**
 * Whether a profile makes sense as a set of facts by date: periods that end after they start and do not overlap, one
 * entry per year, decimals with two places. Nothing here knows tax law; grounds and codes are the rule pack's.
 */
object ProfileRules {
    private const val VAT_NUMBER_MAX = 15
    private const val NAME_MAX = 200
    private const val MAX_BRANCH = 9999
    private const val LIST_MAX = 200
    private const val DECIMALS = 2
    private val YEARS = 1990..2100
    private val CODE = Regex("^[A-Za-z0-9_.-]{1,40}$")
    private val VAT_NUMBER = Regex("^[A-Z]{0,2}[0-9A-Z]{2,13}$")
    private val ACTIVITY_CODE = Regex("^[0-9]{1,5}([.][0-9]{1,2})?$")

    fun check(data: ProfileData) {
        val errors = FieldErrors()
        data.vatRegistrations.forEachIndexed { i, it -> registration(errors, "vatRegistrations[$i]", it) }
        data.vatSettings.forEachIndexed { i, it -> settings(errors, "vatSettings[$i]", it) }
        data.creditCoefficients.forEachIndexed { i, it -> coefficient(errors, "creditCoefficients[$i]", it) }
        data.branches.forEachIndexed { i, it -> branch(errors, "branches[$i]", it) }
        data.representatives.forEachIndexed { i, it -> representative(errors, "representatives[$i]", it) }
        data.payroll.forEachIndexed { i, it ->
            errors.require(it.activityCode == null || ACTIVITY_CODE.matches(it.activityCode), "payroll[$i].activityCode", "invalid")
        }
        data.companyYears.forEachIndexed { i, it -> companyYear(errors, "companyYears[$i]", it) }
        errors.require(data.firstInactiveYear == null || data.firstInactiveYear in YEARS, "firstInactiveYear", "invalid")
        periods(errors, data)
        years(errors, data)
        errors.throwIfAny()
    }

    private fun registration(
        errors: FieldErrors,
        field: String,
        value: VatRegistration,
    ) {
        val number = value.vatNumber
        errors.require(number.length <= VAT_NUMBER_MAX && VAT_NUMBER.matches(number), "$field.vatNumber", "invalid")
        errors.require(CODE.matches(value.ground), "$field.ground", "invalid")
        errors.require((value.address?.length ?: 0) <= NAME_MAX, "$field.address", "too_long")
    }

    private fun settings(
        errors: FieldErrors,
        field: String,
        value: VatSettings,
    ) = errors.require(value.periodKind in VatSettings.PERIOD_KINDS, "$field.periodKind", "invalid")

    private fun coefficient(
        errors: FieldErrors,
        field: String,
        value: CreditCoefficient,
    ) {
        errors.require(value.year in YEARS, "$field.year", "invalid")
        val inRange = value.value >= BigDecimal.ZERO && value.value <= BigDecimal.ONE
        errors.require(inRange && value.value.scale() <= DECIMALS, "$field.value", "invalid")
    }

    private fun branch(
        errors: FieldErrors,
        field: String,
        value: Branch,
    ) {
        errors.require(value.number in 0..MAX_BRANCH, "$field.number", "invalid")
        errors.require((value.name?.length ?: 0) <= NAME_MAX, "$field.name", "too_long")
    }

    private fun representative(
        errors: FieldErrors,
        field: String,
        value: Representative,
    ) {
        errors.require(value.name.isNotBlank(), "$field.name", "required")
        errors.require(value.name.length <= NAME_MAX, "$field.name", "too_long")
        errors.require(value.capacity in Representative.CAPACITIES, "$field.capacity", "invalid")
        listOf("town" to value.town, "postCode" to value.postCode, "address" to value.address).forEach { (name, text) ->
            errors.require((text?.length ?: 0) <= NAME_MAX, "$field.$name", "too_long")
        }
    }

    private fun companyYear(
        errors: FieldErrors,
        field: String,
        value: CompanyYear,
    ) {
        errors.require(value.year in YEARS, "$field.year", "invalid")
        listOf("netSales" to value.netSales, "assets" to value.assets).forEach { (name, amount) ->
            errors.require(amount == null || (amount.signum() >= 0 && amount.scale() <= DECIMALS), "$field.$name", "invalid")
        }
        errors.require((value.averageStaff ?: 0) >= 0, "$field.averageStaff", "invalid")
    }

    private fun periods(
        errors: FieldErrors,
        data: ProfileData,
    ) {
        noOverlap(errors, "vatRegistrations", data.vatRegistrations)
        noOverlap(errors, "vatSettings", data.vatSettings)
        noOverlap(errors, "representatives", data.representatives)
        noOverlap(errors, "payroll", data.payroll)
        ordered(errors, "branches", data.branches)
        val twice =
            data.branches
                .groupBy { it.number }
                .values
                .any { overlaps(it) }
        errors.require(!twice, "branches", "overlaps")
    }

    private fun noOverlap(
        errors: FieldErrors,
        field: String,
        list: List<Dated>,
    ) {
        ordered(errors, field, list)
        errors.require(!overlaps(list), field, "overlaps")
    }

    private fun ordered(
        errors: FieldErrors,
        field: String,
        list: List<Dated>,
    ) {
        errors.require(list.size <= LIST_MAX, field, "too_many")
        list.forEachIndexed { i, it -> errors.require(it.to?.isBefore(it.from) != true, "$field[$i].to", "before_from") }
    }

    private fun overlaps(list: List<Dated>): Boolean =
        list.sortedBy { it.from }.zipWithNext().any { (one, next) -> one.to?.isBefore(next.from) != true }

    private fun years(
        errors: FieldErrors,
        data: ProfileData,
    ) {
        val coefficients = data.creditCoefficients.map { it.year to it.final }
        errors.require(coefficients.size == coefficients.toSet().size, "creditCoefficients", "duplicate_year")
        val company = data.companyYears.map { it.year }
        errors.require(company.size == company.toSet().size, "companyYears", "duplicate_year")
    }
}
