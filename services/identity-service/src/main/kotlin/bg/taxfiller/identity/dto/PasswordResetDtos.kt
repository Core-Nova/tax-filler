package bg.taxfiller.identity.dto

import jakarta.validation.constraints.Email
import jakarta.validation.constraints.NotBlank
import jakarta.validation.constraints.Size

data class PasswordResetRequest(
    @field:NotBlank @field:Email @field:Size(max = 254) val email: String,
)

/** Empty or odd values are not rejected by validation: the service answers `invalid_token` and `weak_password`. */
data class PasswordResetConfirmRequest(
    @field:Size(max = 200) val token: String,
    @field:Size(max = 1000) val newPassword: String,
)

data class PasswordResetAccepted(
    val status: String = "reset_requested",
)
