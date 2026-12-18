package bg.taxfiller.practice.dto

import jakarta.validation.constraints.NotBlank
import jakarta.validation.constraints.Pattern
import jakarta.validation.constraints.Size
import java.time.Instant

/** `BrandingUpdate` (AF27): the name the firm's clients see and its accent colour; null or absent clears a value. */
data class BrandingUpdateRequest(
    @field:Size(max = 80) val displayName: String? = null,
    @field:Pattern(regexp = "^#[0-9a-fA-F]{6}$") val accentColour: String? = null,
)

/** `BrandingLogoUpload`: a PNG or JPEG as base64 (at most 100 KB decoded; the service reads the type from the bytes). */
data class BrandingLogoRequest(
    @field:NotBlank @field:Size(max = 20) val contentType: String? = null,
    @field:NotBlank @field:Size(max = 140_000) val data: String? = null,
)

/** `BrandingLogo`: the logo as base64 with its type and SHA-256 (hex). */
data class BrandingLogoBody(
    val contentType: String,
    val data: String,
    val sha256: String,
)

/** `Branding`: what the firm set; `onAccentColour` is the text colour the service chose for AA contrast on the accent. */
data class BrandingBody(
    val displayName: String?,
    val accentColour: String?,
    val onAccentColour: String?,
    val logo: BrandingLogoBody?,
    val version: Int,
    val updatedAt: Instant?,
)
