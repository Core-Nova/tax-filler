package bg.taxfiller.practice

import bg.taxfiller.practice.model.AccentContrast
import bg.taxfiller.practice.model.LogoRules
import io.kotest.matchers.doubles.shouldBeGreaterThanOrEqual
import io.kotest.matchers.shouldBe
import io.kotest.matchers.shouldNotBe
import org.junit.jupiter.api.Test
import org.springframework.http.MediaType
import org.springframework.test.web.servlet.delete
import org.springframework.test.web.servlet.get
import org.springframework.test.web.servlet.put
import java.util.Base64

/** A PNG header of [width] x [height] (signature and IHDR; enough for the checks) plus [extra] bytes. */
internal fun pngOf(
    width: Int,
    height: Int,
    extra: Int = 16,
): ByteArray {
    val head =
        byteArrayOf(0x89.toByte(), 0x50, 0x4E, 0x47, 0x0D, 0x0A, 0x1A, 0x0A, 0, 0, 0, 13, 0x49, 0x48, 0x44, 0x52)
    val size = { v: Int -> byteArrayOf((v ushr 24).toByte(), (v ushr 16).toByte(), (v ushr 8).toByte(), v.toByte()) }
    return head + size(width) + size(height) + ByteArray(extra)
}

/** AF27: a firm's portal branding, its AA contrast rule, the logo checks and the tokenless read. */
class BrandingTest : PracticeTestBase() {
    private fun put(
        path: String,
        who: Member,
        body: Any,
    ): Answer =
        read(
            mvc
                .put("/v1/$path") {
                    header("Authorization", "Bearer ${who.token}")
                    contentType = MediaType.APPLICATION_JSON
                    content = json.writeValueAsString(body)
                }.andReturn()
                .response,
        )

    private fun publicRead(firm: String): Answer = read(mvc.get("/v1/public/branding/$firm").andReturn().response)

    private fun errorCode(answer: Answer): String = answer.body!!["errors"][0]["code"].asText()

    @Test
    fun `the on-colour of every accent reaches AA, and a mid tone neither colour reaches is refused`() {
        AccentContrast.onColourFor("#1f5f8b") shouldBe AccentContrast.LIGHT
        AccentContrast.onColourFor("#ffd400") shouldBe AccentContrast.DARK
        AccentContrast.onColourFor("#777777") shouldBe null
        AccentContrast.ratio("#000000", "#ffffff") shouldBe 21.0
        for (grey in 0..255 step 3) {
            val hex = "#%02x%02x%02x".format(grey, grey, grey)
            val on = AccentContrast.onColourFor(hex) ?: continue
            AccentContrast.ratio(hex, on) shouldBeGreaterThanOrEqual AccentContrast.AA_TEXT
        }
    }

    @Test
    fun `a partner sets name and colour, the service picks the text colour, and a low-contrast colour is refused`() {
        val firm = newFirm()
        val partner = partner(firm)
        get("firm-branding", partner).body!!["version"].asInt() shouldBe 0
        val saved = put("firm-branding", partner, mapOf("displayName" to " Example Books ", "accentColour" to "#1F5F8B"))
        saved.status shouldBe 200
        saved.body!!["displayName"].asText() shouldBe "Example Books"
        saved.body!!["accentColour"].asText() shouldBe "#1f5f8b"
        saved.body!!["onAccentColour"].asText() shouldBe "#ffffff"
        val refused = put("firm-branding", partner, mapOf("accentColour" to "#777777"))
        refused.status shouldBe 400
        errorCode(refused) shouldBe "low_contrast"
        put("firm-branding", partner, mapOf("accentColour" to "blue")).status shouldBe 400
        get("firm-branding", partner).body!!["accentColour"].asText() shouldBe "#1f5f8b"
    }

    @Test
    fun `an accountant reads but may not change the branding`() {
        val firm = newFirm()
        val accountant = accountant(firm)
        get("firm-branding", accountant).status shouldBe 200
        put("firm-branding", accountant, mapOf("displayName" to "Example")).status shouldBe 403
    }

    @Test
    fun `only a small PNG or JPEG whose bytes match its type is kept`() {
        val firm = newFirm()
        val partner = partner(firm)
        val png = Base64.getEncoder().encodeToString(pngOf(64, 32))
        val stored = put("firm-branding/logo", partner, mapOf("contentType" to "image/png", "data" to png))
        stored.status shouldBe 200
        stored.body!!["logo"]["sha256"].asText().length shouldBe 64
        stored.body!!["logo"]["data"].asText() shouldBe png
        val svg = Base64.getEncoder().encodeToString("<svg onload='x'/>".toByteArray())
        errorCode(put("firm-branding/logo", partner, mapOf("contentType" to "image/svg+xml", "data" to svg))) shouldBe
            "unsupported_type"
        errorCode(put("firm-branding/logo", partner, mapOf("contentType" to "image/jpeg", "data" to png))) shouldBe "type_mismatch"
        val wide = Base64.getEncoder().encodeToString(pngOf(LogoRules.MAX_SIDE + 1, 10))
        errorCode(put("firm-branding/logo", partner, mapOf("contentType" to "image/png", "data" to wide))) shouldBe "too_large"
        val big = Base64.getEncoder().encodeToString(pngOf(10, 10, LogoRules.MAX_BYTES))
        errorCode(put("firm-branding/logo", partner, mapOf("contentType" to "image/png", "data" to big))) shouldBe "too_large"
        put("firm-branding/logo", partner, mapOf("contentType" to "image/png", "data" to "not base64!")).status shouldBe 400
        get("firm-branding", partner).body!!["logo"]["data"].asText() shouldBe png
        val removed = read(mvc.delete("/v1/firm-branding/logo") { header("Authorization", "Bearer ${partner.token}") }.andReturn().response)
        removed.status shouldBe 200
        removed.body!!["logo"].isNull shouldBe true
    }

    @Test
    fun `the tokenless read shows a firm's branding and nothing for a firm without one`() {
        val firm = newFirm()
        val partner = partner(firm)
        publicRead(firm).status shouldBe 404
        put("firm-branding", partner, mapOf("displayName" to "Example Books", "accentColour" to "#ffd400"))
        val shown = publicRead(firm)
        shown.status shouldBe 200
        shown.body!!["onAccentColour"].asText() shouldBe "#111111"
        publicRead(newFirm()).status shouldBe 404
        val other = newFirm()
        put("firm-branding", partner(other), mapOf("displayName" to "Another"))
        publicRead(firm).body!!["displayName"].asText() shouldNotBe "Another"
    }
}
