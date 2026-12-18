package bg.taxfiller.practice.model

import java.time.Instant
import kotlin.math.pow

/** A firm's logo as stored: its checked type, the bytes and their SHA-256 (hex), which clients use to cache it. */
class BrandingLogo(
    val contentType: String,
    val bytes: ByteArray,
    val sha256: String,
)

/** How a firm's client portal looks (AF27): the name its clients see, one accent colour with its text colour, a logo. */
data class Branding(
    val displayName: String?,
    val accent: String?,
    val onAccent: String?,
    val logo: BrandingLogo?,
    val version: Int,
    val updatedAt: Instant?,
) {
    companion object {
        /** A firm that has set nothing yet. */
        val NONE = Branding(null, null, null, null, 0, null)
    }
}

/** The name and colour a member sets; a null clears the value. */
data class BrandingChange(
    val displayName: String?,
    val accent: String?,
)

/**
 * WCAG 2.2 contrast for the portal's accent colour. The accent is the background of the portal header and of its
 * buttons, so its text colour must reach AA for normal text (4.5:1). The service picks white or near-black, whichever
 * contrasts more; a colour neither reaches (a narrow band of mid tones) is refused.
 */
object AccentContrast {
    const val LIGHT = "#ffffff"
    const val DARK = "#111111"

    /** WCAG AA for normal text. */
    const val AA_TEXT = 4.5

    private val HEX = Regex("^#[0-9a-fA-F]{6}$")
    private const val LOW_CHANNEL = 0.04045
    private const val LOW_DIVISOR = 12.92
    private const val OFFSET = 0.055
    private const val SCALE = 1.055
    private const val GAMMA = 2.4
    private const val RED = 0.2126
    private const val GREEN = 0.7152
    private const val BLUE = 0.0722
    private const val FLARE = 0.05
    private const val MAX_CHANNEL = 255.0
    private const val HEX_RADIX = 16

    /** Whether [colour] is `#rrggbb`. */
    fun isHex(colour: String): Boolean = HEX.matches(colour)

    /** Relative luminance of `#rrggbb` (0 black to 1 white). */
    fun luminance(colour: String): Double {
        val channels = (0 until 3).map { colour.substring(1 + 2 * it, 3 + 2 * it).toInt(HEX_RADIX) / MAX_CHANNEL }
        val linear = channels.map { if (it <= LOW_CHANNEL) it / LOW_DIVISOR else ((it + OFFSET) / SCALE).pow(GAMMA) }
        return RED * linear[0] + GREEN * linear[1] + BLUE * linear[2]
    }

    /** The contrast ratio of two `#rrggbb` colours (1 to 21). */
    fun ratio(
        first: String,
        second: String,
    ): Double {
        val a = luminance(first)
        val b = luminance(second)
        return (maxOf(a, b) + FLARE) / (minOf(a, b) + FLARE)
    }

    /** The text colour for [accent] that reaches AA, or null when neither white nor near-black does. */
    fun onColourFor(accent: String): String? {
        val light = ratio(accent, LIGHT)
        val dark = ratio(accent, DARK)
        val best = if (light >= dark) LIGHT else DARK
        return if (maxOf(light, dark) >= AA_TEXT) best else null
    }
}

/**
 * What a logo may be: PNG or JPEG only (no SVG, which can carry scripts), at most [MAX_BYTES], the type read from the
 * bytes and matching the one declared, and a PNG at most [MAX_SIDE] pixels a side.
 */
object LogoRules {
    const val MAX_BYTES = 102_400
    const val MAX_SIDE = 2048
    const val PNG = "image/png"
    const val JPEG = "image/jpeg"

    private val PNG_MAGIC = byteArrayOf(0x89.toByte(), 0x50, 0x4E, 0x47, 0x0D, 0x0A, 0x1A, 0x0A)
    private val JPEG_MAGIC = byteArrayOf(0xFF.toByte(), 0xD8.toByte(), 0xFF.toByte())
    private const val PNG_WIDTH_AT = 16
    private const val PNG_HEIGHT_AT = 20
    private const val PNG_HEADER_BYTES = 24
    private const val BYTE_MASK = 0xFF
    private const val SHIFT_3 = 24
    private const val SHIFT_2 = 16
    private const val SHIFT_1 = 8

    /** The problem code of [bytes] declared as [contentType], or null when the logo may be stored. */
    fun problemOf(
        contentType: String,
        bytes: ByteArray,
    ): String? =
        when {
            contentType != PNG && contentType != JPEG -> "unsupported_type"
            bytes.isEmpty() -> "required"
            bytes.size > MAX_BYTES -> "too_large"
            contentType == PNG && !startsWith(bytes, PNG_MAGIC) -> "type_mismatch"
            contentType == JPEG && !startsWith(bytes, JPEG_MAGIC) -> "type_mismatch"
            contentType == PNG && !pngSideOk(bytes) -> "too_large"
            else -> null
        }

    private fun startsWith(
        bytes: ByteArray,
        magic: ByteArray,
    ): Boolean = bytes.size >= magic.size && magic.indices.all { bytes[it] == magic[it] }

    private fun pngSideOk(bytes: ByteArray): Boolean {
        if (bytes.size < PNG_HEADER_BYTES) return false
        val width = intAt(bytes, PNG_WIDTH_AT)
        val height = intAt(bytes, PNG_HEIGHT_AT)
        return width in 1..MAX_SIDE && height in 1..MAX_SIDE
    }

    private fun intAt(
        bytes: ByteArray,
        at: Int,
    ): Int =
        (bytes[at].toInt() and BYTE_MASK shl SHIFT_3) or
            (bytes[at + 1].toInt() and BYTE_MASK shl SHIFT_2) or
            (bytes[at + 2].toInt() and BYTE_MASK shl SHIFT_1) or
            (bytes[at + 3].toInt() and BYTE_MASK)
}
