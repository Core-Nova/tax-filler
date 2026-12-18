package bg.taxfiller.practice.unit

import bg.taxfiller.practice.model.Branding
import bg.taxfiller.practice.model.BrandingChange
import bg.taxfiller.practice.model.BrandingLogo
import bg.taxfiller.practice.model.FeatureFlags
import bg.taxfiller.practice.model.ValidationFailedException
import bg.taxfiller.practice.repository.BrandingStamp
import bg.taxfiller.practice.repository.BrandingStore
import bg.taxfiller.practice.service.BrandingService
import bg.taxfiller.web.NotFoundException
import io.kotest.assertions.throwables.shouldThrow
import io.kotest.matchers.shouldBe
import org.junit.jupiter.api.Test
import java.time.Clock
import java.time.ZoneOffset
import java.util.UUID

/** AF27: the flags, the accent colour and logo checks, and what is stored and by whom. */
class BrandingServiceTest {
    private class MemoryBranding : BrandingStore {
        var current = Branding.NONE
        var stamp: BrandingStamp? = null

        override fun find(firmId: UUID) = current

        override fun saveText(
            firmId: UUID,
            branding: Branding,
            stamp: BrandingStamp,
        ): Branding {
            this.stamp = stamp
            current =
                current.copy(
                    displayName = branding.displayName,
                    accent = branding.accent,
                    onAccent = branding.onAccent,
                    version =
                        current.version + 1,
                )
            return current
        }

        override fun saveLogo(
            firmId: UUID,
            logo: BrandingLogo?,
            stamp: BrandingStamp,
        ): Branding {
            this.stamp = stamp
            current = current.copy(logo = logo, version = current.version + 1)
            return current
        }
    }

    private val store = MemoryBranding()
    private val on = mutableSetOf(FeatureFlags.PRACTICE, FeatureFlags.PORTAL_BRANDING)
    private val service =
        BrandingService(store, inlineTransactions(), { key, _, _ -> key in on }, Clock.fixed(NOW, ZoneOffset.UTC))
    private val caller = member("a-member", "partner")

    private fun problem(block: () -> Unit) = shouldThrow<ValidationFailedException> { block() }.problems()

    @Test
    fun `with the branding flag off every route is not found`() {
        on.remove(FeatureFlags.PORTAL_BRANDING)
        shouldThrow<NotFoundException> { service.read(caller) }
        shouldThrow<NotFoundException> { service.update(caller, BrandingChange("A", "#000000")) }
        shouldThrow<NotFoundException> { service.setLogo(caller, "image/png", ByteArray(1)) }
        shouldThrow<NotFoundException> { service.removeLogo(caller) }
        shouldThrow<NotFoundException> { service.publicView(FIRM) }
    }

    @Test
    fun `a firm that set nothing reads the empty branding`() {
        service.read(caller) shouldBe Branding.NONE
    }

    @Test
    fun `the name is trimmed and a blank name clears it`() {
        service.update(caller, BrandingChange("  Acme Books  ", null)).displayName shouldBe "Acme Books"
        service.update(caller, BrandingChange("   ", null)).displayName shouldBe null
    }

    @Test
    fun `the accent is lower cased and gets the text colour that reaches AA`() {
        val dark = service.update(caller, BrandingChange("A", "#1A237E"))
        dark.accent shouldBe "#1a237e"
        dark.onAccent shouldBe "#ffffff"
        service.update(caller, BrandingChange("A", "#FFEB3B")).onAccent shouldBe "#111111"
    }

    @Test
    fun `no accent clears the colour and its text colour`() {
        service.update(caller, BrandingChange("A", "#000000"))
        val cleared = service.update(caller, BrandingChange("A", null))
        cleared.accent shouldBe null
        cleared.onAccent shouldBe null
    }

    @Test
    fun `a colour that is not six digit hex is invalid on accentColour`() {
        listOf("red", "#fff", "000000", "#12345g").forEach {
            problem { service.update(caller, BrandingChange("A", it)) } shouldBe listOf("accentColour" to "invalid")
        }
    }

    @Test
    fun `a mid tone colour is refused for low contrast and nothing is stored`() {
        problem { service.update(caller, BrandingChange("A", "#777777")) } shouldBe listOf("accentColour" to "low_contrast")
        store.current shouldBe Branding.NONE
    }

    @Test
    fun `a change is stamped with the time and the actor`() {
        service.update(caller, BrandingChange("A", "#000000"))
        store.stamp shouldBe BrandingStamp(NOW, "a-member")
    }

    @Test
    fun `a delegate is stamped by the person behind the token`() {
        val delegate = caller.copy(principal = caller.principal.copy(actor = "the-actor"))
        service.update(delegate, BrandingChange("A", "#000000"))
        store.stamp?.by shouldBe "the-actor"
    }

    @Test
    fun `a logo is stored with its type, bytes and SHA-256`() {
        val png =
            ByteArray(40).also {
                byteArrayOf(0x89.toByte(), 0x50, 0x4E, 0x47, 0x0D, 0x0A, 0x1A, 0x0A).copyInto(it)
                it[19] = 8
                it[23] =
                    8
            }
        val saved = service.setLogo(caller, "image/png", png)
        saved.logo?.contentType shouldBe "image/png"
        saved.logo?.sha256?.length shouldBe 64
        service.setLogo(caller, "image/png", png).logo?.sha256 shouldBe saved.logo?.sha256
    }

    @Test
    fun `an unsupported logo type is a problem on contentType and the others on data`() {
        problem { service.setLogo(caller, "image/svg+xml", ByteArray(10)) } shouldBe listOf("contentType" to "unsupported_type")
        problem { service.setLogo(caller, "image/png", ByteArray(0)) } shouldBe listOf("data" to "required")
        problem { service.setLogo(caller, "image/png", ByteArray(200)) } shouldBe listOf("data" to "type_mismatch")
        problem { service.setLogo(caller, "image/jpeg", ByteArray(102_401)) } shouldBe listOf("data" to "too_large")
    }

    @Test
    fun `removing the logo keeps the name and colour`() {
        service.update(caller, BrandingChange("A", "#000000"))
        val removed = service.removeLogo(caller)
        removed.logo shouldBe null
        removed.displayName shouldBe "A"
    }

    @Test
    fun `the public view needs the practice flag as well`() {
        service.update(caller, BrandingChange("A", "#000000"))
        on.remove(FeatureFlags.PRACTICE)
        shouldThrow<NotFoundException> { service.publicView(FIRM) }
    }

    @Test
    fun `a firm without branding looks like an unknown firm`() {
        shouldThrow<NotFoundException> { service.publicView(FIRM) }
    }

    @Test
    fun `a firm with branding is shown to its clients`() {
        service.update(caller, BrandingChange("Acme", "#000000"))
        service.publicView(FIRM).displayName shouldBe "Acme"
    }
}
