package bg.taxfiller.identity.dto

import jakarta.validation.constraints.NotBlank
import jakarta.validation.constraints.Pattern
import jakarta.validation.constraints.Size
import java.time.Instant
import java.time.LocalDate

/** `POST /v1/users/me/consents`: a decision on one purpose. [channel] is set by the BFF from the client platform. */
data class ConsentDecisionRequest(
    @field:NotBlank @field:Size(max = 40) val purpose: String,
    @field:NotBlank @field:Size(max = 40) val version: String,
    @field:NotBlank @field:Pattern(regexp = "given|withdrawn") val decision: String,
    @field:Pattern(regexp = "web|app") val channel: String? = null,
)

/** One configured purpose and the account's newest decision on it. */
data class ConsentPurposeDto(
    val purpose: String,
    val currentVersion: String,
    val required: Boolean,
    val withdrawable: Boolean,
    /** `given`, `withdrawn`, or `none` when the account never decided. */
    val status: String,
    val version: String?,
    val decidedAt: Instant?,
    val channel: String?,
    val requiresAcceptance: Boolean,
    /** V07: the legal document of the purpose (its text at `GET /v1/legal/{document}`), null for a purpose without one. */
    val document: String?,
    /** V07: the day the version in force applies from; null while it is a draft. */
    val effectiveDate: LocalDate?,
    /** V07: whether the version in force changes what was agreed (everyone is asked again). */
    val material: Boolean,
    /** V07: what changed in the version in force, per language; empty when none is written. */
    val changes: Map<String, String>,
    /** The day the version in force applies to this account (its e-mail names the same day); null while it is a draft. */
    val appliesOn: LocalDate?,
)

/** One decision of the history. */
data class ConsentHistoryDto(
    val purpose: String,
    val version: String,
    val decision: String,
    val channel: String?,
    val decidedAt: Instant,
)

/** `GET /v1/users/me/consents` (D15). */
data class ConsentsDto(
    val requiresAcceptance: Boolean,
    val purposes: List<ConsentPurposeDto>,
    val history: List<ConsentHistoryDto>,
)
