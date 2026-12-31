package bg.taxfiller.practice.unit

import bg.taxfiller.practice.model.Authorities
import bg.taxfiller.practice.model.FirmLegalDetails
import bg.taxfiller.practice.model.PoaFacts
import bg.taxfiller.practice.service.PoaTextRenderer
import io.kotest.matchers.shouldBe
import io.kotest.matchers.shouldNotBe
import io.kotest.matchers.string.shouldContain
import io.kotest.matchers.string.shouldNotContain
import org.junit.jupiter.api.Test
import java.time.LocalDate

/** The wording of a power of attorney (V45): every scope and capability has its words in both languages. */
class PoaTextRendererTest {
    private val firm =
        FirmLegalDetails(
            "Example Ledger OOD",
            "Exampletown",
            "1 Example Street",
            "000",
            "office@example.test",
            "Example Register 000",
            false,
            null,
        )
    private val facts =
        PoaFacts(
            "Example Ltd",
            "company",
            "000000000",
            firm,
            null,
            "general",
            Authorities.CAPABILITIES.toList(),
            LocalDate.of(2031, 12, 31),
        )

    @Test
    fun `every scope names its authority and every capability has its words`() {
        val general = PoaTextRenderer.render(facts)
        listOf("(НАП)", "(НОИ)", "да подава декларации", "електронните услуги", "да представлява").forEach { general.bg shouldContain it }
        listOf("(NRA)", "(NSSI)", "file returns", "electronic services", "represent the principal").forEach { general.en shouldContain it }
        val vat = PoaTextRenderer.render(facts.copy(scope = "vat"))
        vat.bg shouldContain "ДДС"
        vat.bg shouldNotContain "НОИ"
        PoaTextRenderer.render(facts.copy(scope = "social_security")).bg shouldNotContain "НАП"
        val filing = PoaTextRenderer.render(facts.copy(capabilities = listOf("filing")))
        filing.bg shouldNotContain "да представлява упълномощителя"
        filing.en shouldNotContain "represent the principal"
    }

    @Test
    fun `the Bulgarian text governs, the right to withdraw is named and approval is not a signature`() {
        val text = PoaTextRenderer.render(facts)
        text.bg shouldContain "Меродавен е българският текст"
        text.en shouldContain "the Bulgarian text governs"
        text.bg shouldContain "Отказ от това право няма сила"
        text.bg shouldContain "Това още не е подпис"
        text.en shouldContain "This is not yet a signature"
        text.version shouldBe PoaTextRenderer.VERSION
        PoaTextRenderer.render(facts.copy(expiresOn = null)).bg shouldContain "Без краен срок"
    }

    @Test
    fun `a person's identifier is left out and a name cannot add a line`() {
        PoaTextRenderer.render(facts).bg shouldContain "ЕИК/БУЛСТАТ 000000000"
        PoaTextRenderer.render(facts.copy(principalKind = "person")).bg shouldNotContain "000000000"
        PoaTextRenderer.render(facts.copy(principalName = "Example\n7. Example clause")).bg shouldContain "Example 7. Example clause"
    }

    @Test
    fun `any fact in the text changes its hash`() {
        val hash = PoaTextRenderer.render(facts).hash
        PoaTextRenderer.render(facts).hash shouldBe hash
        listOf(
            facts.copy(principalName = "Other"),
            facts.copy(firm = firm.copy(seat = "Other")),
            facts.copy(holderName = "Example Member"),
            facts.copy(scope = "vat"),
            facts.copy(capabilities = listOf("filing")),
            facts.copy(expiresOn = null),
        ).forEach { PoaTextRenderer.render(it).hash shouldNotBe hash }
    }
}
