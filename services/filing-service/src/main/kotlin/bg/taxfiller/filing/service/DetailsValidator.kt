package bg.taxfiller.filing.service

import bg.taxfiller.filing.model.ChildDetails
import bg.taxfiller.filing.model.CountryRules
import bg.taxfiller.filing.model.DetailsInput
import bg.taxfiller.filing.model.EngineJurisdiction
import bg.taxfiller.filing.model.HealthDataGate
import bg.taxfiller.filing.model.HomeAddress
import bg.taxfiller.filing.model.SpouseDetails
import bg.taxfiller.filing.model.TaxCase
import bg.taxfiller.filing.model.TaxpayerDetails
import bg.taxfiller.jurisdiction.IdentifierKind
import bg.taxfiller.web.Problem
import org.springframework.stereotype.Component

/** The details are not valid; [errors] name each field by path and give a stable code. Never carries a value. */
class FieldValidationException(
    val errors: List<Problem.FieldError>,
) : RuntimeException("validation_failed")

/**
 * Checks "Your details" with the rules of the case's country (CY11): its adapter checks them against the pack's details
 * schema (`details.yaml`) and its own rules between fields, and reports every problem by path and code at once
 * (`children[0].personalId` `invalid_egn` for BG). Valid details are then put in the form that is stored
 * ([DetailsNormaliser]). This service holds no country's rules of its own.
 */
@Component
class DetailsValidator(
    private val rules: CountryRules,
    private val health: HealthDataGate,
) {
    /**
     * [validate] in the case's jurisdiction, then V13: details that mark a child disabled need the taxpayer's
     * `health_data` consent (403 `health_consent_required`, [HealthDataGate]).
     */
    fun validateFor(
        case: TaxCase,
        input: DetailsInput,
    ): TaxpayerDetails {
        val details = validate(case.jurisdiction, input)
        health.checkDetails(case, details)
        return details
    }

    fun validate(
        jurisdiction: EngineJurisdiction,
        input: DetailsInput,
    ): TaxpayerDetails {
        val problems = rules.detailsProblems(jurisdiction, DetailsMaps.of(input))
        if (problems.isNotEmpty()) throw FieldValidationException(problems.map { Problem.FieldError(it.field, it.code) })
        return DetailsNormaliser(rules.schema(jurisdiction), rules.identifiers(jurisdiction)).normalise(input)
    }

    /** The scheme of each valid personal number of [details] (`egn`, `lnch` for BG), as the country's adapter tells it. */
    fun schemes(
        jurisdiction: EngineJurisdiction,
        details: TaxpayerDetails,
    ): Map<String, String> {
        val ids = rules.identifiers(jurisdiction)
        val numbers = listOfNotNull(details.egn) + details.children.flatMap { listOfNotNull(it.personalId, it.otherParent?.personalId) }
        return numbers.distinct().mapNotNull { n -> ids.scheme(IdentifierKind.PERSONAL_ID, n)?.let { n to it } }.toMap()
    }
}

/** The details as the adapter's checks read them: the keys of the details API, nothing for a value not given. */
internal object DetailsMaps {
    fun of(input: DetailsInput): Map<String, Any?> =
        compact(
            "firstName" to input.firstName,
            "middleName" to input.middleName,
            "lastName" to input.lastName,
            "egn" to input.egn,
            "iban" to input.iban,
            "address" to input.address,
            "phone" to input.phone,
            "email" to input.email,
            "taxResidence" to input.taxResidence,
            "details" to input.details,
            "children" to input.children?.map(::child),
            "spouse" to input.spouse?.let(::spouse),
            "repairedHome" to input.repairedHome?.let(::home),
        )

    private fun child(c: ChildDetails): Map<String, Any?> =
        compact(
            "firstName" to c.firstName,
            "middleName" to c.middleName,
            "lastName" to c.lastName,
            "personalId" to c.personalId,
            "birthDate" to c.birthDate,
            "residence" to c.residence,
            "role" to c.role,
            "notInStateCare" to c.notInStateCare,
            "disabled" to c.disabled,
            "disabilityDecision" to
                c.disabilityDecision?.let { compact("number" to it.number, "date" to it.date, "validUntil" to it.validUntil) },
            "otherParent" to
                c.otherParent?.let {
                    compact(
                        "firstName" to it.firstName,
                        "middleName" to it.middleName,
                        "lastName" to it.lastName,
                        "personalId" to it.personalId,
                    )
                },
        )

    private fun spouse(s: SpouseDetails): Map<String, Any?> =
        compact(
            "firstName" to s.firstName,
            "middleName" to s.middleName,
            "lastName" to s.lastName,
            "personalId" to s.personalId,
            "loanSignedBy" to s.loanSignedBy,
        )

    private fun home(h: HomeAddress): Map<String, Any?> =
        compact(
            "region" to h.region,
            "municipality" to h.municipality,
            "settlement" to h.settlement,
            "postcode" to h.postcode,
            "street" to h.street,
        )

    private fun compact(vararg entries: Pair<String, Any?>): Map<String, Any?> = entries.filter { it.second != null }.toMap()
}
