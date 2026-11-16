package bg.taxfiller.filing.dto

import bg.taxfiller.filing.CaseResponse
import com.fasterxml.jackson.databind.JsonNode
import java.time.Instant

/** Body of `PUT /cases/{id}/details`: the whole set; a missing or blank value clears the field. */
data class PutDetailsRequest(
    val firstName: String? = null,
    val middleName: String? = null,
    val lastName: String? = null,
    val egn: String? = null,
    val iban: String? = null,
    val address: String? = null,
    val phone: String? = null,
    val email: String? = null,
    /** Computation inputs by key (`children.count`, `relief.*`, `advance.freelance`); counts as integers, amounts as decimals. */
    val details: Map<String, Any?>? = null,
)

/** The fields of "Your details" as shown to the person. */
data class DetailsFields(
    val firstName: String?,
    val middleName: String?,
    val lastName: String?,
    val egn: String?,
    val iban: String?,
    val address: String?,
    val phone: String?,
    val email: String?,
    val details: Map<String, String>,
)

data class DetailsResponse(
    val case: CaseResponse,
    /** What is stored; the personal number is masked to its last four digits unless the owner asked for `reveal=egn`. */
    val stored: DetailsFields,
    /** From confirmed documents, only while nothing is stored; null otherwise. Not stored until the person saves. */
    val suggested: DetailsFields?,
)

data class ComputationResponse(
    val caseVersion: Int,
    val rulePackVersion: String,
    val computedAt: Instant,
    /** tax-engine's `Computation` unchanged (contracts/computation/README.md). */
    val computation: JsonNode,
)

data class MissingEntryDto(
    /** `QUESTION`, `DOCUMENT` or `DETAIL`. */
    val kind: String,
    val key: String,
    /** `{ bg, en }`. */
    val reason: JsonNode,
    val refs: List<String>,
)

data class MissingResponse(
    val case: CaseResponse,
    val currency: String,
    val missing: List<MissingEntryDto>,
)
