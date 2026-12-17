package bg.taxfiller.jurisdiction

import bg.taxfiller.jurisdiction.fixture.FourDigits
import io.kotest.assertions.throwables.shouldThrow
import io.kotest.matchers.shouldBe
import io.kotest.matchers.string.shouldNotContain
import org.junit.jupiter.api.Test
import java.math.BigDecimal
import java.util.Currency

class ValueTypesTest {
    @Test
    fun `a country code is two letters in upper case`() {
        CountryCode.of(" bg ").value shouldBe "BG"
        JurisdictionKey.of("de", 2026).toString() shouldBe "DE/2026"
        listOf("", "B", "BGR", "B1", "Ä1").forEach { raw ->
            shouldThrow<IllegalArgumentException> { CountryCode.of(raw) }
        }
    }

    @Test
    fun `a text falls back to English, then to its first language`() {
        val both = LocalText(mapOf("bg" to "Данък", "en" to "Tax"))
        both.inLanguage("bg") shouldBe "Данък"
        both.inLanguage("de") shouldBe "Tax"
        LocalText(mapOf("de" to "Steuer")).inLanguage("fr") shouldBe "Steuer"
        shouldThrow<IllegalArgumentException> { LocalText(emptyMap()) }
    }

    @Test
    fun `a text keys its languages by BCP-47 tag and resolves with the pack's languages`() {
        val text = LocalText.of("qaa" to "Ïñçömé", "en" to "Income")
        text.inLanguage("qaa", listOf("qaa", "en")) shouldBe "Ïñçömé"
        text.inLanguage("de", listOf("qaa", "en")) shouldBe "Income"
        text.inLanguage(null, listOf("qaa", "en")) shouldBe "Ïñçömé"
        LocalText.of("bg" to "Данък").inLanguage("de", listOf("bg", "en")) shouldBe "Данък"
        LocalText.of("pt-BR" to "Imposto").byLanguage.keys shouldBe setOf("pt-BR")
        listOf("", "B", "english", "en_GB", "1a").forEach { tag ->
            shouldThrow<IllegalArgumentException> { LocalText.of(tag to "x") }
        }
    }

    @Test
    fun `a pack text needs the default language and only declared languages`() {
        LocalText.of("bg" to "Данък", "en" to "Tax").problems("q.text", listOf("bg", "en")) shouldBe emptyList()
        LocalText.of("bg" to "Данък").problems("q.text", listOf("bg", "en")) shouldBe emptyList()
        LocalText.of("en" to "Tax").problems("q.text", listOf("bg", "en")) shouldBe
            listOf("q.text has no text in the pack's default language bg")
        LocalText.of("bg" to "Данък", "de" to "Steuer").problems("q.text", listOf("bg", "en")) shouldBe
            listOf("q.text has a text in de, which the pack does not declare")
        LocalText.of("bg" to "Данък", "en" to " ").problems("q.text", listOf("bg", "en")) shouldBe
            listOf("q.text has a blank text in en")
    }

    @Test
    fun `adapter versions and requirements parse and match`() {
        AdapterVersion.parse("3") shouldBe AdapterVersion(3, 0, 0)
        AdapterVersion.parse("3.1.2").toString() shouldBe "3.1.2"
        (AdapterVersion.parse("3.10.0") > AdapterVersion.parse("3.9.9")) shouldBe true

        val caret = AdapterRequirement.parse("bg@^3.1")
        caret.toString() shouldBe "bg@^3.1.0"
        caret.isSatisfiedBy("bg", AdapterVersion.parse("3.4.0")) shouldBe true
        caret.isSatisfiedBy("bg", AdapterVersion.parse("3.0.9")) shouldBe false
        caret.isSatisfiedBy("bg", AdapterVersion.parse("4.0.0")) shouldBe false
        caret.isSatisfiedBy("de", AdapterVersion.parse("3.4.0")) shouldBe false

        val exact = AdapterRequirement.parse("bg@3.1.0")
        exact.isSatisfiedBy("bg", AdapterVersion.parse("3.1.0")) shouldBe true
        exact.isSatisfiedBy("bg", AdapterVersion.parse("3.1.1")) shouldBe false

        listOf("bg", "@^3", "BG@^3", "bg@^x").forEach { raw ->
            shouldThrow<IllegalArgumentException> { AdapterRequirement.parse(raw) }
        }
    }

    @Test
    fun `an identifier check never shows the value it checked`() {
        val valid = FourDigits.check("12 34")
        valid shouldBe IdentifierCheck.Valid("1234")
        valid.toString() shouldNotContain "1234"
        FourDigits.check("12a4") shouldBe IdentifierCheck.Invalid("invalid_format")
        IdentifierKind.PERSONAL_ID.fieldType shouldBe "personal_id"
    }

    @Test
    fun `a pack header needs a version and a language, a channel offer a channel`() {
        val key = JurisdictionKey.of("XT", 2026)
        val eur = Currency.getInstance("EUR")
        val adapter = AdapterRequirement.parse("xt@^1")
        shouldThrow<IllegalArgumentException> { PackHeader(key, " ", eur, listOf("en"), null, adapter) }
        shouldThrow<IllegalArgumentException> { PackHeader(key, "1", eur, emptyList(), null, adapter) }
        shouldThrow<IllegalArgumentException> { ChannelOffer(emptyList(), null) }
        TaxSummary(BigDecimal("100.00"), BigDecimal("10.00"), BigDecimal("-5.00")).balance.signum() shouldBe -1
    }
}
