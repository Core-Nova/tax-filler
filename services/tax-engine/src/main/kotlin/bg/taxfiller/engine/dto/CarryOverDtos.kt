package bg.taxfiller.engine.dto

/**
 * `POST /v1/{country}/{year}/carryover` (CY08): the answers of the person's return for [fromYear] (the year before, as
 * the pack's carry-over map says), keyed by last year's question keys. Never stored or logged.
 */
data class CarryOverRequest(
    val fromYear: Int,
    val answers: Map<String, Any?> = emptyMap(),
)

/** One prefill suggestion: this year's question [key] gets [value], the answer to last year's [fromKey]. */
data class CarryOverSuggestion(
    val key: String,
    val value: Any?,
    val fromKey: String,
)

/**
 * An answer of last year that is not suggested, with the reason only (never the value): `not_carried` (the map does not
 * carry it), `not_answered` (null), `invalid` (it does not fit this year's question; [code] says why, as
 * `interview/validate` would).
 */
data class CarryOverSkip(
    val fromKey: String,
    val reason: String,
    val code: String? = null,
)

/** Prefill suggestions for a new year from last year's answers; the person confirms them in the interview. */
data class CarryOverResponse(
    val from: String,
    val packVersion: String,
    val packChecksum: String,
    val suggestions: List<CarryOverSuggestion>,
    val skipped: List<CarryOverSkip>,
)
