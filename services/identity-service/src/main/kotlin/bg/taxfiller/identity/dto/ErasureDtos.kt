package bg.taxfiller.identity.dto

import jakarta.validation.constraints.NotBlank
import jakarta.validation.constraints.Size
import java.time.Instant
import java.util.UUID

/** Body of `DELETE /v1/users/me`: the current password, typed again. */
data class DeleteAccountRequest(
    @field:NotBlank @field:Size(max = 128) val password: String?,
)

data class DeleteAccountResponse(
    val status: String,
    val deletedAt: Instant,
)

data class ServiceErasureDto(
    val service: String,
    val confirmedAt: Instant?,
)

data class ErasureStatusDto(
    val userId: UUID,
    val deletedAt: Instant,
    val complete: Boolean,
    val services: List<ServiceErasureDto>,
)
