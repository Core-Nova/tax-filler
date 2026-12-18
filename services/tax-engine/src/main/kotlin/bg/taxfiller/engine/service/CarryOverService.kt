package bg.taxfiller.engine.service

import bg.taxfiller.engine.dto.CarryOverRequest
import bg.taxfiller.engine.dto.CarryOverResponse
import bg.taxfiller.engine.dto.CarryOverSkip
import bg.taxfiller.engine.dto.CarryOverSuggestion
import bg.taxfiller.engine.rules.CarryOverMap
import bg.taxfiller.engine.rules.CarryOverTransform
import bg.taxfiller.engine.rules.Interview
import bg.taxfiller.engine.rules.RulePacks
import bg.taxfiller.engine.rules.Validation
import bg.taxfiller.jurisdiction.JurisdictionKey
import bg.taxfiller.web.ProblemException
import org.springframework.http.HttpStatus
import org.springframework.stereotype.Service

/**
 * Prefill suggestions for a new tax year from the answers of the year before (CY08), by the year's `carryover.yaml`:
 * each listed answer is carried (only `copy` exists) under this year's key and kept only when this year's question
 * accepts it (the same check as `interview/validate`). Stateless: nothing is stored, and neither answers nor values are
 * logged. Filing-service, the BFF and the client do not call it yet (a later item: prefill when a case for a new year
 * is created).
 */
@Service
class CarryOverService(
    private val packs: RulePacks,
) {
    fun suggest(
        key: JurisdictionKey,
        request: CarryOverRequest,
    ): CarryOverResponse {
        val map = packs.carryOver(key)
        if (request.fromYear != map.from.taxYear) {
            throw ProblemException(
                HttpStatus.UNPROCESSABLE_ENTITY,
                YEAR_MISMATCH,
                "Answers of another year",
                "this pack carries answers of ${map.from.taxYear}, not ${request.fromYear}",
            )
        }
        val interview = packs.interview(key)
        val results = request.answers.toSortedMap().map { (fromKey, value) -> carryOne(map, interview, fromKey, value) }
        return CarryOverResponse(
            from = "${map.from.country.value}/${map.from.taxYear}",
            packVersion = packs.pack(key).version,
            packChecksum = packs.checksum(key),
            suggestions = results.filterIsInstance<CarryOverSuggestion>().sortedBy { it.key },
            skipped = results.filterIsInstance<CarryOverSkip>(),
        )
    }

    /** One answer of last year: a suggestion, or the reason it is not one. */
    private fun carryOne(
        map: CarryOverMap,
        interview: Interview,
        fromKey: String,
        value: Any?,
    ): Any {
        val rule = map.rule(fromKey)
        val to = rule?.to
        if (rule == null || to == null) return CarryOverSkip(fromKey, NOT_CARRIED)
        if (value == null) return CarryOverSkip(fromKey, NOT_ANSWERED)
        val carried =
            when (rule.transform) {
                CarryOverTransform.COPY -> value
            }
        return when (val check = interview.validate(to, carried)) {
            Validation.Ok -> CarryOverSuggestion(to, carried, fromKey)
            is Validation.Invalid -> CarryOverSkip(fromKey, INVALID, check.code)
        }
    }

    companion object {
        const val YEAR_MISMATCH = "carryover_year_mismatch"
        const val NOT_CARRIED = "not_carried"
        const val NOT_ANSWERED = "not_answered"
        const val INVALID = "invalid"
    }
}
