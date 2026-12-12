package bg.taxfiller.notification

import bg.taxfiller.notification.model.TemplateLocale
import io.kotest.matchers.collections.shouldContainExactlyInAnyOrder
import io.kotest.matchers.string.shouldContain
import io.kotest.matchers.string.shouldNotContain
import org.junit.jupiter.api.Test

/** Client portal: the `portal_invitation` template identity-service asks for: the accept link and the last day of the code. */
class PortalInvitationTemplateTest {
    private val template = RealTemplates.repository.find("portal_invitation")!!
    private val link = "https://app.taxfiller.localhost/portal/invitations/accept?code=abc_DEF-123"

    private fun render(locale: TemplateLocale) =
        RealTemplates.renderer.render(
            template,
            locale,
            RealTemplates.validator.validate(template, mapOf("link" to link, "date" to "2026-12-07")),
        )

    @Test
    fun `the params are the link and the date`() {
        template.params.keys shouldContainExactlyInAnyOrder listOf("link", "date")
    }

    @Test
    fun `renders in both languages with the link, the date and no name or address`() {
        TemplateLocale.entries.forEach {
            val out = render(it)
            out.html shouldContain "href=\"$link\""
            out.text shouldContain link
            listOf(out.html, out.text).forEach { part -> part shouldContain "07.12.2026" }
            listOf(out.subject, out.html, out.text).forEach { part ->
                part shouldNotContain "{{"
                part shouldNotContain "@"
            }
        }
    }
}
