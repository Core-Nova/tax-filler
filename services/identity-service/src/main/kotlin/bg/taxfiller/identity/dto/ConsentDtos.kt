package bg.taxfiller.identity.dto

import jakarta.validation.constraints.NotBlank
import jakarta.validation.constraints.Pattern
import jakarta.validation.constraints.Size
import java.time.Instant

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
