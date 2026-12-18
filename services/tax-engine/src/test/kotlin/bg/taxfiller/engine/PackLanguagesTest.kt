package bg.taxfiller.engine

import bg.taxfiller.engine.rules.DocumentRules
import bg.taxfiller.engine.rules.LocalTextJson
import bg.taxfiller.engine.rules.PackLanguages
import bg.taxfiller.engine.rules.RulePack
import bg.taxfiller.engine.rules.texts
import bg.taxfiller.jurisdiction.JurisdictionKey
import bg.taxfiller.jurisdiction.LocalText
import com.fasterxml.jackson.databind.ObjectMapper
import com.fasterxml.jackson.module.kotlin.registerKotlinModule
import io.kotest.assertions.throwables.shouldThrow
import io.kotest.matchers.shouldBe
import io.kotest.matchers.string.shouldContain
import org.junit.jupiter.api.Test

/** CY19: pack texts are LocalText maps in the pack's declared languages, the default one always present. */
class PackLanguagesTest {
    private val mapper = ObjectMapper().registerKotlinModule().registerModule(LocalTextJson.module)

    @Test
    fun `a LocalText is written and read as the language map itself`() {
        val text = LocalText.of("bg" to "Данък", "en" to "Tax")
        mapper.writeValueAsString(text) shouldBe """{"bg":"Данък","en":"Tax"}"""
        mapper.readValue("""{"qaa":"[[Tax]]","pt-BR":"Imposto"}""", LocalText::class.java).byLanguage.keys shouldBe
            setOf("qaa", "pt-BR")
        shouldThrow<Exception> { mapper.readValue("""{"English":"Tax"}""", LocalText::class.java) }
        shouldThrow<Exception> { mapper.readValue("{}", LocalText::class.java) }
    }

    @Test
    fun `every text of the BG packs has Bulgarian and English`() {
        listOf(2025, 2026).map { JurisdictionKey.of("BG", it) }.forEach { key ->
            val texts = RulePack.load(key).texts() + DocumentRules.load(key, RulePack.load(key)).texts()
            texts.filter { (_, text) -> text.byLanguage.keys != setOf("bg", "en") }.map { it.first } shouldBe emptyList()
        }
    }

    @Test
    fun `a text without the default language or in an undeclared one stops the pack`() {
        val texts =
            listOf("questions.Q1.text" to LocalText.of("en" to "Tax"), "questions.Q2.text" to LocalText.of("bg" to "Б", "de" to "D"))
        val failure =
            shouldThrow<IllegalArgumentException> { PackLanguages.require("questions.yaml of XX/2026", listOf("bg", "en"), texts) }
        failure.message shouldContain "questions.Q1.text has no text in the pack's default language bg"
        failure.message shouldContain "questions.Q2.text has a text in de, which the pack does not declare"
        PackLanguages.require("questions.yaml of XX/2026", listOf("bg", "en", "de"), texts.drop(1))
    }

    @Test
    fun `the texts of messages yaml are found at any depth`() {
        val yaml =
            """
            issues:
              a: { bg: 'А', en: 'A' }
            ui:
              screen:
                title: { bg: 'Т', en: 'T' }
            """.trimIndent()
        PackLanguages.messageTexts(yaml.toByteArray()).map { it.first } shouldBe listOf("issues.a", "ui.screen.title")
        PackLanguages.messageTexts(null) shouldBe emptyList()
    }
}
