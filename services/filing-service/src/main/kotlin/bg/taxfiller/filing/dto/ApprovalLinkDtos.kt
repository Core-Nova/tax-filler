package bg.taxfiller.filing.dto

import com.fasterxml.jackson.databind.JsonNode

/** `POST /v1/approval-link/decision` (AC07): `approve`, or `decline` with the client's reason. */
data class LinkDecisionRequest(
    val decision: String? = null,
    val reason: String? = null,
)

/**
 * What the link page shows (AC07): the bound return (year, country, currency, version, when it was sent), the stored
 * result's headline values of that version (`result` null when none is stored) and the main form's rows (labels in the
 * pack's languages). No name, identifier or answer.
 */
data class LinkCaseResponse(
    val caseId: String,
    val taxYear: Int,
    val country: String,
    val currency: String,
    val version: Int,
    val status: String,
    val preparedAt: String?,
    val preparationId: String?,
    val result: LinkResultDto?,
    val formRows: List<JsonNode>,
)

/** The headline values of a result, as decimal strings (`tax.result` below zero is a refund). */
data class LinkResultDto(
    val totalBase: String?,
    val taxableBase: String?,
    val taxDue: String?,
    val withheld: String?,
    val credits: String?,
    val advancePaid: String?,
    val result: String?,
)

/** The answer to a decision: the case's new status (`approved`, or `in_progress` after a decline) and its version. */
data class LinkDecisionResponse(
    val caseId: String,
    val decision: String,
    val status: String,
    val version: Int,
)
