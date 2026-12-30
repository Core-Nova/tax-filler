package bg.taxfiller.engine.service

import bg.taxfiller.engine.model.CorporateAdjustment
import bg.taxfiller.engine.model.CorporateAdvancesInput
import bg.taxfiller.engine.model.CorporateAsset
import bg.taxfiller.engine.model.CorporateDifferenceKind
import bg.taxfiller.engine.model.CorporateExpenseTaxInput
import bg.taxfiller.engine.model.CorporatePersonalUse
import bg.taxfiller.engine.model.CorporateReturnInput
import bg.taxfiller.engine.model.CorporateSizeInput
import bg.taxfiller.engine.model.CorporateUseMethod
import bg.taxfiller.engine.model.CorporateWithholdingInput
import bg.taxfiller.engine.rules.corporate.CorporatePack
import bg.taxfiller.web.ProblemException
import org.springframework.http.HttpStatus
import java.math.BigDecimal

/** Checks a company tax request against the pack before it is computed: 400 with a code, never with a figure of the request. */
internal class CorporateInputs(
    private val pack: CorporatePack,
) {
    private val taxYear = pack.main.taxYear

    fun require(input: CorporateReturnInput) {
        entity(input.entityKind)
        limited(input.adjustments, input.donations, input.losses, input.openDifferences, input.depreciation?.assets.orEmpty())
        input.adjustments.forEach(::adjustment)
        input.depreciation?.assets?.forEach(::asset)
        unique(
            "depreciation.assets",
            input.depreciation
                ?.assets
                .orEmpty()
                .map { it.ref },
        )
        known("donations", input.donations.map { it.kind }) { pack.donation(it) }
        unique("losses", input.losses.map { it.year to it.foreign })
        if (input.losses.any { it.year >= taxYear }) throw badRequest(VALUE, "A loss is not of an earlier year")
        known("openDifferences", input.openDifferences.map { it.code }) { code ->
            pack.adjustment(code)?.takeIf { it.kind == CorporateDifferenceKind.TEMPORARY }
        }
        input.expenseTax?.let(::expenseTax)
        if (input.interest?.run { allExpense != null && allExpense < expense } == true) {
            throw badRequest(VALUE, "All interest is less than a part of it")
        }
        percent(input.advances?.yearlyInterestPercent)
        val s = input.statements
        positive(
            listOf(s.income, s.expenses, s.separateIncome, s.separateExpenses, input.relief) +
                listOfNotNull(s.netSales, input.depreciation?.accounting) +
                input.donations.map { it.amount } + input.losses.flatMap { listOf(it.amount, it.used) } +
                input.openDifferences.map { it.amount } +
                listOfNotNull(input.interest?.expense, input.interest?.allExpense, input.interest?.income, input.interest?.averageDebt) +
                listOfNotNull(input.advances?.declared, input.advances?.paid),
        )
    }

    fun require(input: CorporateAdvancesInput) {
        entity(input.entityKind)
        positive(listOfNotNull(input.netSalesTwoYearsBefore))
        if (input.foundedYear?.let { it > taxYear } == true) throw badRequest(VALUE, "The year of founding is after the tax year")
    }

    fun require(input: CorporateWithholdingInput) {
        if (input.payments.isEmpty()) throw badRequest(VALUE, "At least one payment is needed")
        limited(input.payments)
        known("payments", input.payments.map { it.kind }) { pack.payment(it) }
        unique("payments", input.payments.map { it.ref })
        if (input.payments.any { it.date.year != taxYear }) throw badRequest(VALUE, "A payment is not in the year of the path")
        input.payments.forEach { percent(it.treatyPercent) }
        positive(input.payments.flatMap { listOfNotNull(it.amount, it.yearTotal) })
    }

    fun require(input: CorporateSizeInput) {
        entity(input.entityKind)
        val years = input.years.map { it.year }.sorted()
        if (years.isEmpty() || years.size > MAX_YEARS || years != ((taxYear - years.size + 1)..taxYear).toList()) {
            throw badRequest("corporate_years_invalid", "The years are not the tax year and the years right before it, each once")
        }
        known("category", listOfNotNull(input.category)) { c ->
            pack.parts.sizes.sizes
                .firstOrNull { it.category == c }
        }
        if (input.years.any { it.staff < 0 }) throw badRequest(VALUE, "A value is negative")
        positive(input.years.flatMap { listOf(it.assets, it.netSales) } + listOfNotNull(input.financingReceived))
    }

    private fun entity(kind: String) = known("entityKind", listOf(kind)) { pack.entity(it) }

    private fun adjustment(adjustment: CorporateAdjustment) {
        known("adjustments", listOf(adjustment.code)) { pack.adjustment(it) }
        positive(listOf(adjustment.amount))
        if (adjustment.direction !in pack.adjustment(adjustment.code)?.enter.orEmpty()) {
            throw badRequest("corporate_adjustment_direction", "An adjustment is computed or does not go in this direction")
        }
    }

    private fun asset(asset: CorporateAsset) {
        known("depreciation.assets", listOf(asset.category)) { pack.category(it) }
        known("depreciation.assets.option", listOfNotNull(asset.option)) { o ->
            pack.category(asset.category)?.options?.firstOrNull { it.option == o }
        }
        positive(listOf(asset.taxValue, asset.accumulated))
        percent(asset.percent)
        if (asset.months !in 0..MONTHS || asset.limitedYears?.let { it !in 1..MAX_LIFE } == true) {
            throw badRequest(VALUE, "The months or years of an asset are out of range")
        }
    }

    private fun expenseTax(input: CorporateExpenseTaxInput) {
        limited(input.social, input.personalUse)
        known("expenseTax.social", input.social.map { it.kind }) { pack.social(it) }
        known("expenseTax.personalUse", input.personalUse.map { it.kind }) { pack.use(it) }
        positive(listOf(input.representative) + input.social.map { it.amount } + input.personalUse.map { it.cost })
        if (input.social.any { it.personMonths !in 0..MAX_PERSON_MONTHS }) throw badRequest(VALUE, "The person-months are out of range")
        input.personalUse.forEach(::units)
    }

    /** The flat share only when the act gives one, units only for an asset that may be measured, and private use not above all use. */
    private fun units(use: CorporatePersonalUse) {
        val def = pack.use(use.kind)
        if (use.method == CorporateUseMethod.FLAT) {
            if (def?.flatPercent == null) throw badRequest("corporate_use_method", "This asset has no flat share")
            return
        }
        val own = use.privateUnits
        val all = use.totalUnits
        if (def?.units != true) throw badRequest("corporate_use_method", "This asset has a flat share only")
        val fits = own != null && all != null && all > 0 && own in 0..all
        if (!fits) throw badRequest(VALUE, "The private and total units do not fit")
    }

    private fun limited(vararg lists: List<*>) {
        if (lists.any { it.size > MAX_ENTRIES }) {
            throw ProblemException(HttpStatus.PAYLOAD_TOO_LARGE, "corporate_input_too_large", "Too many entries for one call")
        }
    }

    /** Names the field of an unknown code, never the code itself. */
    private fun known(
        field: String,
        codes: List<String>,
        find: (String) -> Any?,
    ) {
        if (codes.any { find(it) == null }) throw badRequest("corporate_code_unknown", "Unknown code in $field; see corporate/layout")
    }

    private fun unique(
        field: String,
        keys: List<Any>,
    ) {
        if (keys.distinct().size != keys.size) throw badRequest(VALUE, "Something is there twice in $field")
    }

    private fun positive(amounts: List<BigDecimal>) {
        if (amounts.any { it.signum() < 0 }) throw badRequest(VALUE, "An amount is negative")
    }

    private fun percent(percent: BigDecimal?) {
        if (percent != null && percent !in PERCENTS) throw badRequest(VALUE, "A percentage is not between 0 and 100")
    }

    private fun badRequest(
        code: String,
        title: String,
    ) = ProblemException(HttpStatus.BAD_REQUEST, code, title)

    private companion object {
        const val VALUE = "corporate_value_invalid"
        const val MAX_ENTRIES = 5_000
        const val MAX_YEARS = 10
        const val MONTHS = 12
        const val MAX_LIFE = 100
        const val MAX_PERSON_MONTHS = 1_000_000
        val PERCENTS = BigDecimal.ZERO..BigDecimal(100)
    }
}
