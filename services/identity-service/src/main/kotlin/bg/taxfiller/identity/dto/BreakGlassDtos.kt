package bg.taxfiller.identity.dto

import jakarta.validation.constraints.NotBlank
import jakarta.validation.constraints.Pattern
import jakarta.validation.constraints.Size

/** `POST /admin/break-glass`: the support ticket (an opaque reference), a reason code and the user's account id. */
data class BreakGlassRequestDto(
    @field:NotBlank @field:Size(max = 64) @field:Pattern(regexp = "^[A-Za-z0-9._#-]+$") val ticket: String,
    @field:NotBlank val reason: String,
    @field:NotBlank val userId: String,
)

data class BreakGlassSessionDto(
    val id: String,
    val ticket: String,
    val reason: String,
    val requestedBy: String,
    val userId: String,
    val status: String,
    val decidedBy: String?,
    val createdAt: String,
    val decidedAt: String?,
    val openedAt: String?,
    val expiresAt: String?,
    val endedAt: String?,
)

data class BreakGlassListDto(
    val items: List<BreakGlassSessionDto>,
)

data class BreakGlassTokenDto(
    val accessToken: String,
    val tokenType: String,
    val expiresAt: String,
)
