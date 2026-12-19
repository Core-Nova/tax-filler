package bg.taxfiller.notification

import bg.taxfiller.notification.mapper.TextTemplateYamlMapper
import bg.taxfiller.notification.model.TemplateLocale
import bg.taxfiller.notification.model.TextTemplates
import bg.taxfiller.notification.model.TextUse
import io.kotest.assertions.throwables.shouldThrow
import io.kotest.matchers.collections.shouldContainAll
import io.kotest.matchers.shouldBe
import org.junit.jupiter.api.Test

/**
 * AF21 guard: SMS and Viber carry only the fixed texts of `catalogue/texts.yaml`, whose only placeholders are the link
 * and the one-time code. A text with any other placeholder (a name, an amount, a message) fails here and at startup.
 */
class TextTemplatesTest {
    private val file = requireNotNull(javaClass.classLoader.getResource("catalogue/texts.yaml")).readText()

    @Test
    fun `every text uses only the allowed placeholders, and exactly the ones it declares`() {
        val templates = TextTemplateYamlMapper().templates(file)
        templates.all.map { it.name } shouldContainAll listOf("notice", "verify_phone")
        templates.all.forEach { template ->
            template.bodies.keys shouldBe TemplateLocale.entries.toSet()
            template.bodies.values.forEach { body ->
                (TextTemplates.placeholders(body) - TextTemplates.ALLOWED_PARAMS) shouldBe emptySet()
                TextTemplates.placeholders(body) shouldBe template.params
            }
        }
    }

    @Test
    fun `a text with another placeholder is refused when the catalogue is read`() {
        val bad =
            """
            texts:
              notice:
                use: notice
                params: [link, first_name]
                bg: 'Здравейте, {{first_name}}: {{link}}'
                en: 'Hello {{first_name}}: {{link}}'
            """.trimIndent()
        shouldThrow<IllegalArgumentException> { TextTemplateYamlMapper().templates(bad) }
        val undeclared =
            """
            texts:
              notice:
                use: notice
                params: [link]
                bg: '{{link}} {{amount}}'
                en: '{{link}}'
            """.trimIndent()
        shouldThrow<IllegalArgumentException> { TextTemplateYamlMapper().templates(undeclared) }
    }

    @Test
    fun `rendering refuses a wrong use or a param the template does not have`() {
        val templates = TextTemplateYamlMapper().templates(file)
        templates.render("verify_phone", TextUse.NOTICE, TemplateLocale.EN, mapOf("code" to "123456")) shouldBe null
        templates.render("verify_phone", TextUse.COMMAND, TemplateLocale.EN, mapOf("link" to "x")) shouldBe null
        templates.render("notice", TextUse.NOTICE, TemplateLocale.EN, mapOf("link" to "https://example.test/a")) shouldBe
            "New message from your accountant: https://example.test/a"
    }
}
