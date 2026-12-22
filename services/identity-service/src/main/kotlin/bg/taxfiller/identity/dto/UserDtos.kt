package bg.taxfiller.identity.dto

import com.fasterxml.jackson.databind.JsonNode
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
    /**
     * AF56 (flag `portal.self_signup`): `{kind: firm_page, firmId, pageVersion, slug?}`, the firm's public page the sign-up
     * came from. Raw JSON, so that with the flag off it is ignored as an unknown field is; read by `SelfSignupMapper`.
     */
    val origin: JsonNode? = null,
    /** AF56: the name typed on the firm's page (personal data: sealed at rest, given to that firm only). */
    val displayName: JsonNode? = null,
    /** AF56: the optional tick for the firm's news, which practice-service records. */
    val newsConsent: JsonNode? = null,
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
