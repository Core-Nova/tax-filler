package bg.taxfiller.practice.mapper

import bg.taxfiller.practice.dto.BrandingBody
import bg.taxfiller.practice.dto.BrandingLogoBody
import bg.taxfiller.practice.model.Branding
import java.util.Base64

/** [Branding] to its contract shape (`Branding`), the logo bytes as base64. */
object BrandingMapper {
    fun body(branding: Branding): BrandingBody =
        BrandingBody(
            displayName = branding.displayName,
            accentColour = branding.accent,
            onAccentColour = branding.onAccent,
            logo = branding.logo?.let { BrandingLogoBody(it.contentType, Base64.getEncoder().encodeToString(it.bytes), it.sha256) },
            version = branding.version,
            updatedAt = branding.updatedAt,
        )

    /** The decoded bytes of a base64 upload; null when it is not base64. */
    fun bytesOf(data: String): ByteArray? = runCatching { Base64.getDecoder().decode(data.trim()) }.getOrNull()
}
