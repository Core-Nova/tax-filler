package bg.taxfiller.accounting.dto

import jakarta.validation.constraints.NotBlank
import jakarta.validation.constraints.NotNull
import jakarta.validation.constraints.Size
import java.time.Instant
import java.util.UUID

/** `TransitionRequest`: the target status (one of the record's `actions`) and the fields the move asks for. */
data class TransitionRequest(
    @field:NotBlank @field:Size(max = 40) val to: String? = null,
    val input: Map<String, String?>? = null,
)

/** The query of the profile and VAT month lists. */
data class RecordListParams(
    val client: UUID? = null,
    val entity: UUID? = null,
    val status: String? = null,
    val limit: Int? = null,
    val cursor: String? = null,
)

/** `AccountingSettings`: [version] goes back with a change. */
data class AccountingSettingsData(
    val version: Int,
    val requireApproval: Boolean,
    val updatedAt: Instant?,
)

/** `AccountingSettingsChange`. */
data class AccountingSettingsChange(
    @field:NotNull val version: Int? = null,
    @field:NotNull val requireApproval: Boolean? = null,
)

/** `ErasureRequest`: a dry run unless [dryRun] is false. */
data class ErasureRequest(
    val dryRun: Boolean = true,
)
