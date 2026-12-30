package bg.taxfiller.filing.service

import bg.taxfiller.filing.mapper.TaxpayerDetailsMapper
import bg.taxfiller.filing.model.CountryRules
import bg.taxfiller.filing.model.DetailsInput
import bg.taxfiller.filing.model.ReadOnlyCallers
import bg.taxfiller.filing.model.TaxCase
import bg.taxfiller.filing.model.TaxpayerDetails
import bg.taxfiller.filing.repository.TaxpayerDetailsRepository
import bg.taxfiller.jurisdiction.FieldProblem
import org.springframework.stereotype.Component

/**
 * "Your details" as stored, checked again with the country adapter's own check ([CountryRules]): details saved before the
 * adapter had a rule were never held to it, and the engine reads only counts, so it cannot see the mistake.
 *
 * Only the problems in [RECHECKED] count: a check of everything would block returns for formats and missing fields that
 * never blocked them. A return that is filed, being filed or over stays as it is.
 */
@Component
class StoredDetailsCheck(
    private val details: TaxpayerDetailsRepository,
    private val mapper: TaxpayerDetailsMapper,
    private val rules: CountryRules,
) {
    fun find(case: TaxCase): TaxpayerDetails? = details.find(case.id)?.let(mapper::toModel)

    /** What the person has to correct before the return is final, by path and code; never a value. */
    fun problems(
        case: TaxCase,
        stored: TaxpayerDetails? = find(case),
    ): List<FieldProblem> {
        if (stored == null || ReadOnlyCallers.isFrozen(case)) return emptyList()
        return rules.detailsProblems(case.jurisdiction, DetailsMaps.of(asInput(stored))).filter { it.code in RECHECKED }
    }

    private fun asInput(stored: TaxpayerDetails) =
        DetailsInput(
            firstName = stored.firstName,
            middleName = stored.middleName,
            lastName = stored.lastName,
            egn = stored.egn,
            iban = stored.iban,
            address = stored.address,
            phone = stored.phone,
            email = stored.email,
            details = stored.details,
            taxResidence = stored.taxResidence,
            children = stored.children,
            spouse = stored.spouse,
            repairedHome = stored.repairedHome,
        )

    private companion object {
        /** Codes of the adapters' checks that change the tax without a trace; the rule behind each stays in the adapter. */
        val RECHECKED = setOf("child_age_not_eligible")
    }
}
