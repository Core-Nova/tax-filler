package bg.taxfiller.identity.dto

import jakarta.validation.constraints.Email
import jakarta.validation.constraints.NotBlank
import jakarta.validation.constraints.Pattern
import jakarta.validation.constraints.Size
import java.util.UUID

data class RegisterRequest(
    @field:NotBlank @field:Email @field:Size(max = 254) val email: String,
    @field:NotBlank @field:Size(max = 128) val password: String,
    /** D15: the person ticked "I accept the terms and the privacy notice"; false is refused, absent is an older client. */
    val acceptTerms: Boolean? = null,
    /** D15: where the acceptance was given (`web` or `app`), set by the BFF from the client platform. */
    @field:Pattern(regexp = "web|app") val channel: String? = null,
)

data class VerifyRequest(
    @field:NotBlank @field:Size(max = 200) val token: String,
)

data class MeResponse(
    val id: UUID,
    val email: String,
    val emailVerified: Boolean,
    val roles: List<String>,
    /** The account tier (AC02): `personal` or `accountant`. */
    val tier: String,
)
