package bg.taxfiller.identity.dto

import jakarta.validation.constraints.Min
import jakarta.validation.constraints.NotNull
import jakarta.validation.constraints.Pattern
import java.util.UUID

/** `POST /v1/firm-self-joins` (AF56): a signed-in person asks to join a firm from its public page at [pageVersion]. */
data class FirmSelfJoinRequest(
    @field:NotNull val firmId: UUID?,
    @field:NotNull @field:Min(1) val pageVersion: Int?,
    /** The page address, as on the page (optional; kept for the firm's records). */
    @field:Pattern(regexp = "^[a-z0-9][a-z0-9-]{1,46}[a-z0-9]$") val slug: String? = null,
    /** The optional tick for the firm's news; practice-service records it. */
    val newsConsent: Boolean? = null,
)

/**
 * `GET /v1/internal/self-signups/{signupId}` for practice-service (scope `signups:read`): personal data, never logged
 * ([toString] gives the id only).
 */
data class SelfSignupDto(
    val signupId: UUID,
    val userId: UUID,
    val firmId: UUID,
    val email: String,
    val displayName: String?,
    val newsConsent: Boolean,
) {
    override fun toString(): String = "SelfSignupDto($signupId)"
}
