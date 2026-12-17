package bg.taxfiller.filing.model

import bg.taxfiller.jurisdiction.DetailsSchema
import bg.taxfiller.jurisdiction.FieldProblem
import bg.taxfiller.jurisdiction.IdentifierKind

/**
 * The rules of a case's country this service needs, from that country's adapter (CY11): the checks of "Your details"
 * against the pack's details schema, and the country's identifier schemes. This service holds no country's rules of its
 * own. A jurisdiction no adapter or pack serves is 400 `jurisdiction_not_supported`.
 */
interface CountryRules {
    /** The details schema of the jurisdiction's current pack (`details.yaml`): field types for normalising. */
    fun schema(jurisdiction: EngineJurisdiction): DetailsSchema

    /** Every problem of [details] (keys of the details API), by path and code; empty when there is none. */
    fun detailsProblems(
        jurisdiction: EngineJurisdiction,
        details: Map<String, Any?>,
    ): List<FieldProblem>

    /** The country's identifier schemes of the jurisdiction. */
    fun identifiers(jurisdiction: EngineJurisdiction): Identifiers
}

/** The identifier schemes of one country. Never logs a value. */
interface Identifiers {
    /** The form to store of [raw] when it is a valid identifier of [kind] in one of the country's schemes, else null. */
    fun normalise(
        kind: IdentifierKind,
        raw: String,
    ): String?

    /** The name of the country's scheme [value] is valid in (for example `egn`), or null when it is valid in none. */
    fun scheme(
        kind: IdentifierKind,
        value: String,
    ): String?
}
