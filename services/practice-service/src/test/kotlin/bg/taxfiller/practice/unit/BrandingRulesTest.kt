package bg.taxfiller.practice.unit

import bg.taxfiller.practice.dto.BrandingBody
import bg.taxfiller.practice.mapper.BrandingMapper
import bg.taxfiller.practice.model.AccentContrast
import bg.taxfiller.practice.model.Branding
import bg.taxfiller.practice.model.BrandingLogo
import bg.taxfiller.practice.model.LogoRules
import io.kotest.matchers.doubles.plusOrMinus
import io.kotest.matchers.doubles.shouldBeGreaterThan
import io.kotest.matchers.doubles.shouldBeLessThan
import io.kotest.matchers.shouldBe
import org.junit.jupiter.api.Test
import java.time.Instant

/** AF27: the contrast of the portal accent colour (WCAG 2.2) and what a logo may be. */
class BrandingRulesTest {
    /** A PNG header of [width] by [height] pixels padded to [size] bytes: enough for the rules, not a picture. */
    private fun png(
        width: Int = 64,
        height: Int = 64,
        size: Int = 200,
    ): ByteArray {
        val bytes = ByteArray(size)
        byteArrayOf(0x89.toByte(), 0x50, 0x4E, 0x47, 0x0D, 0x0A, 0x1A, 0x0A).copyInto(bytes)
        listOf(16 to width, 20 to height).forEach { (at, value) ->
            (0 until 4).forEach { bytes[at + it] = (value shr (24 - 8 * it)).toByte() }
        }
        return bytes
    }

    private fun jpeg(size: Int = 200) = ByteArray(size).also { byteArrayOf(0xFF.toByte(), 0xD8.toByte(), 0xFF.toByte()).copyInto(it) }

    @Test
    fun `black on white is the largest contrast, 21 to 1`() {
        AccentContrast.ratio("#000000", "#ffffff") shouldBe (21.0 plusOrMinus 0.001)
    }

    @Test
    fun `a colour against itself has no contrast`() {
        AccentContrast.ratio("#3366cc", "#3366cc") shouldBe 1.0
    }

    @Test
    fun `contrast does not depend on the order of the colours`() {
        AccentContrast.ratio("#123456", "#fedcba") shouldBe AccentContrast.ratio("#fedcba", "#123456")
    }

    @Test
    fun `the luminance of black is zero and of white one`() {
        AccentContrast.luminance("#000000") shouldBe 0.0
        AccentContrast.luminance("#ffffff") shouldBe (1.0 plusOrMinus 1e-9)
    }

    @Test
    fun `green weighs more than red and red more than blue`() {
        val red = AccentContrast.luminance("#ff0000")
        val green = AccentContrast.luminance("#00ff00")
        val blue = AccentContrast.luminance("#0000ff")
        green shouldBeGreaterThan red
        red shouldBeGreaterThan blue
    }

    @Test
    fun `upper and lower case hex give the same luminance`() {
        AccentContrast.luminance("#AbCdEf") shouldBe AccentContrast.luminance("#abcdef")
    }

    @Test
    fun `only a six digit hex with a hash is a colour`() {
        listOf("#000000", "#ABCDEF", "#abcdef").forEach { AccentContrast.isHex(it) shouldBe true }
        listOf("000000", "#000", "#00000g", "#0000000", "red", "", " #000000").forEach { AccentContrast.isHex(it) shouldBe false }
    }

    @Test
    fun `a dark accent gets white text`() {
        AccentContrast.onColourFor("#000000") shouldBe "#ffffff"
        AccentContrast.onColourFor("#1a237e") shouldBe "#ffffff"
    }

    @Test
    fun `a light accent gets near black text`() {
        AccentContrast.onColourFor("#ffffff") shouldBe "#111111"
        AccentContrast.onColourFor("#ffeb3b") shouldBe "#111111"
    }

    @Test
    fun `a mid tone neither text colour reaches is refused`() {
        AccentContrast.onColourFor("#777777") shouldBe null
        AccentContrast.ratio("#777777", AccentContrast.LIGHT) shouldBeLessThan AccentContrast.AA_TEXT
        AccentContrast.ratio("#777777", AccentContrast.DARK) shouldBeLessThan AccentContrast.AA_TEXT
    }

    @Test
    fun `the lightest grey that still takes white text is accepted`() {
        AccentContrast.ratio("#767676", AccentContrast.LIGHT) shouldBeGreaterThan AccentContrast.AA_TEXT
        AccentContrast.onColourFor("#767676") shouldBe "#ffffff"
    }

    @Test
    fun `whatever text colour is chosen reaches AA`() {
        listOf("#0b3d91", "#c62828", "#2e7d32", "#f9a825", "#00acc1", "#6a1b9a", "#e0e0e0").forEach { accent ->
            val on = AccentContrast.onColourFor(accent)
            if (on != null) AccentContrast.ratio(accent, on) shouldBeGreaterThan (AccentContrast.AA_TEXT - 1e-9)
        }
    }

    @Test
    fun `a good PNG and a good JPEG may be stored`() {
        LogoRules.problemOf("image/png", png()) shouldBe null
        LogoRules.problemOf("image/jpeg", jpeg()) shouldBe null
    }

    @Test
    fun `SVG and any other type are not supported`() {
        listOf("image/svg+xml", "image/gif", "text/html", "application/pdf", "", "IMAGE/PNG").forEach {
            LogoRules.problemOf(it, png()) shouldBe "unsupported_type"
        }
    }

    @Test
    fun `an empty logo is required`() {
        LogoRules.problemOf("image/png", ByteArray(0)) shouldBe "required"
    }

    @Test
    fun `a logo may be at most 100 kilobytes`() {
        LogoRules.problemOf("image/png", png(size = LogoRules.MAX_BYTES)) shouldBe null
        LogoRules.problemOf("image/png", png(size = LogoRules.MAX_BYTES + 1)) shouldBe "too_large"
        LogoRules.problemOf("image/jpeg", jpeg(size = LogoRules.MAX_BYTES + 1)) shouldBe "too_large"
    }

    @Test
    fun `the type is read from the bytes, not from the label`() {
        LogoRules.problemOf("image/png", jpeg()) shouldBe "type_mismatch"
        LogoRules.problemOf("image/jpeg", png()) shouldBe "type_mismatch"
        LogoRules.problemOf("image/png", "<svg onload=alert(1)>".toByteArray().copyOf(200)) shouldBe "type_mismatch"
    }

    @Test
    fun `a PNG is at most 2048 pixels a side and at least one`() {
        LogoRules.problemOf("image/png", png(2048, 2048)) shouldBe null
        LogoRules.problemOf("image/png", png(2049, 100)) shouldBe "too_large"
        LogoRules.problemOf("image/png", png(100, 2049)) shouldBe "too_large"
        LogoRules.problemOf("image/png", png(0, 100)) shouldBe "too_large"
    }

    @Test
    fun `a PNG cut before its header ends is refused`() {
        val short = png().copyOf(20)
        LogoRules.problemOf("image/png", short) shouldBe "too_large"
    }

    @Test
    fun `a file shorter than the signature does not match`() {
        LogoRules.problemOf("image/png", byteArrayOf(0x89.toByte(), 0x50)) shouldBe "type_mismatch"
        LogoRules.problemOf("image/jpeg", byteArrayOf(0xFF.toByte())) shouldBe "type_mismatch"
    }

    @Test
    fun `branding with nothing set is version zero`() {
        Branding.NONE.version shouldBe 0
        Branding.NONE.logo shouldBe null
    }

    @Test
    fun `the mapper puts the logo bytes in base64`() {
        val logo = BrandingLogo("image/png", byteArrayOf(1, 2, 3), "abc")
        val body: BrandingBody = BrandingMapper.body(Branding("Acme", "#000000", "#ffffff", logo, 2, Instant.EPOCH))
        body.displayName shouldBe "Acme"
        body.accentColour shouldBe "#000000"
        body.onAccentColour shouldBe "#ffffff"
        body.logo?.data shouldBe "AQID"
        body.logo?.sha256 shouldBe "abc"
        body.version shouldBe 2
    }

    @Test
    fun `the mapper leaves the logo out when there is none`() {
        BrandingMapper.body(Branding.NONE).logo shouldBe null
    }

    @Test
    fun `an upload is decoded from base64 or refused`() {
        BrandingMapper.bytesOf("AQID")?.toList() shouldBe listOf<Byte>(1, 2, 3)
        BrandingMapper.bytesOf("  AQID \n")?.toList() shouldBe listOf<Byte>(1, 2, 3)
        BrandingMapper.bytesOf("not base64!!") shouldBe null
    }
}
