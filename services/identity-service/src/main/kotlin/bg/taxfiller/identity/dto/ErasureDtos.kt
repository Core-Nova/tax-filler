package bg.taxfiller.identity.dto

import jakarta.validation.constraints.Size
import java.time.Instant
import java.util.UUID

/**
 * Body of `DELETE /v1/users/me`: the current password, typed again. Left out only by an account without a password, which
 * proves the person with a fresh Google sign-in instead (`POST /v1/users/me/reauthentication`).
 */
data class DeleteAccountRequest(
    @field:Size(max = 128) val password: String? = null,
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
