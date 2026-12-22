package bg.taxfiller.notification

import bg.taxfiller.notification.model.TemplateLocale
import io.kotest.matchers.collections.shouldContainExactlyInAnyOrder
import io.kotest.matchers.string.shouldContain
import io.kotest.matchers.string.shouldNotContain
import org.junit.jupiter.api.Test

/** AF56: the `firm_join_existing` template identity-service asks for when a verified address signs up on a firm's page. */
class FirmJoinExistingTemplateTest {
    private val template = RealTemplates.repository.find("firm_join_existing")!!
    private val link = "https://app.taxfiller.localhost/firms/sample-firm/join"

    private fun render(locale: TemplateLocale) =
        RealTemplates.renderer.render(
            template,
            locale,
            RealTemplates.validator.validate(template, mapOf("link" to link)),
        )

    @Test
    fun `the only param is the link`() {
        template.params.keys shouldContainExactlyInAnyOrder listOf("link")
    }

    @Test
    fun `renders in both languages with the link and no name or address`() {
        TemplateLocale.entries.forEach {
            val out = render(it)
            out.html shouldContain "href=\"$link\""
            out.text shouldContain link
            listOf(out.subject, out.html, out.text).forEach { part ->
                part shouldNotContain "{{"
                part shouldNotContain "@"
            }
        }
    }
}
