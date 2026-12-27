package bg.taxfiller.engine.service

import bg.taxfiller.engine.dto.AdvanceTaxForm
import bg.taxfiller.engine.dto.AdvanceTaxLayoutResponse
import bg.taxfiller.engine.dto.AdvanceTaxResponse
import bg.taxfiller.engine.mapper.AdvanceTaxMapper
import bg.taxfiller.engine.mapper.AdvanceTaxSource
import bg.taxfiller.engine.model.AdvanceTaxIncome
import bg.taxfiller.engine.model.AdvanceTaxInput
import bg.taxfiller.engine.model.AdvanceTaxQuarterInput
import bg.taxfiller.engine.model.FeatureFlags
import bg.taxfiller.engine.rules.DueDates
import bg.taxfiller.engine.rules.RulePacks
import bg.taxfiller.engine.rules.advancetax.AdvanceTaxCalculator
import bg.taxfiller.engine.rules.advancetax.AdvanceTaxPack
import bg.taxfiller.jurisdiction.JurisdictionKey
import bg.taxfiller.web.NotFoundException
import bg.taxfiller.web.ProblemException
import org.springframework.http.HttpStatus
import org.springframework.stereotype.Service

/**
 * The quarterly advance tax of a person (TX23), from the pack's `advance-tax.yaml`. Computed on the request and forgotten: amounts are
 * not stored, logged or repeated in an error. Behind flag `portal.advance_tax` for the caller: 404 `not_found` while off. It makes no
 * file for the tax authority.
 */
@Service
class AdvanceTaxService(
    private val packs: RulePacks,
    private val flags: FeatureFlags,
) {
    /** What the form asks: the kinds of income with their statutory expenses and the date of each quarter. */
    fun layout(
        key: JurisdictionKey,
        subject: String?,
    ): AdvanceTaxLayoutResponse {
        if (!flags.enabled(FeatureFlags.ADVANCE_TAX, subject)) throw NotFoundException()
        val source = AdvanceTaxSource(packs.header(key).version, packs.checksum(key), packs.advanceTax(key))
        return AdvanceTaxMapper.layout(source, calculator(key).quarterDates())
    }

    /** [subject] is the caller's `sub`, the flag's targeting key. */
    fun compute(
        key: JurisdictionKey,
        input: AdvanceTaxInput,
        subject: String?,
    ): AdvanceTaxResponse {
        if (!flags.enabled(FeatureFlags.ADVANCE_TAX, subject)) throw NotFoundException()
        val pack = packs.advanceTax(key)
        require(pack, input)
        val computed = calculator(key).compute(input)
        val form = pack.main.form
        return AdvanceTaxResponse(
            taxYear = key.taxYear,
            currency = pack.main.currency,
            packVersion = packs.header(key).version,
            packChecksum = packs.checksum(key),
            blocked = computed.blocked,
            form = AdvanceTaxForm(form.code, form.name, form.legalRef, false, form.fileNote, form.filingNote),
            quarters = computed.quarters,
            findings = computed.findings,
            verify = pack.book.verify(computed.topics),
            notChecked = pack.book.notChecked(computed.topics),
        )
    }

    private fun calculator(key: JurisdictionKey) =
        AdvanceTaxCalculator(packs.advanceTax(key), DueDates(packs.deadlines(key), packs.holidays(key)))

    private fun require(
        pack: AdvanceTaxPack,
        input: AdvanceTaxInput,
    ) {
        val quarters = input.quarters
        when {
            quarters.isEmpty() -> throw badRequest(INVALID, "At least one quarter is needed")
            quarters.any { it.quarter !in AdvanceTaxCalculator.QUARTERS } -> throw badRequest(INVALID, "A quarter is not 1 to 4")
            quarters.distinctBy { it.quarter }.size != quarters.size -> throw badRequest(INVALID, "A quarter is there twice")
        }
        quarters.forEach { require(pack, it) }
    }

    private fun require(
        pack: AdvanceTaxPack,
        quarter: AdvanceTaxQuarterInput,
    ) {
        val incomes = quarter.incomes.orEmpty()
        val sums = incomes.flatMap(::amounts) + listOfNotNull(quarter.contributions, quarter.paid)
        when {
            incomes.size > MAX_INCOMES -> throw badRequest(INVALID, "Too many incomes in a quarter")
            incomes.any { pack.kind(it.kind) == null } -> throw badRequest("advance_tax_kind_unknown", "Unknown kind of income")
            sums.any { it.signum() < 0 } -> throw badRequest(INVALID, "An amount is negative")
        }
    }

    private fun amounts(income: AdvanceTaxIncome) = listOfNotNull(income.amount, income.withheld)

    private fun badRequest(
        code: String,
        title: String,
    ) = ProblemException(HttpStatus.BAD_REQUEST, code, title)

    private companion object {
        const val INVALID = "advance_tax_input_invalid"
        const val MAX_INCOMES = 500
    }
}
