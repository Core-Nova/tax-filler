package bg.taxfiller.notification

import bg.taxfiller.notification.model.TemplateLocale
import io.kotest.matchers.collections.shouldContainExactly
import io.kotest.matchers.shouldBe
import io.kotest.matchers.string.shouldContain
import io.kotest.matchers.string.shouldNotContain
import org.junit.jupiter.api.Test

/** D12: the `password_reset` template that identity-service asks for, rendered in both languages with its one `link` param. */
class PasswordResetTemplateTest {
    private val template = RealTemplates.repository.find("password_reset")!!
    private val link = "https://app.taxfiller.localhost/reset-password?token=abc_DEF-123"

    private fun render(locale: TemplateLocale) =
        RealTemplates.renderer.render(template, locale, RealTemplates.validator.validate(template, mapOf("link" to link)))

    @Test
    fun `the only param is a link`() {
        template.params.keys.toList() shouldContainExactly listOf("link")
        RealTemplates.validator.validate(template, template.sampleParams()).keys shouldContainExactly listOf("link")
    }

    @Test
    fun `renders in Bulgarian with the link in the button and in plain text`() {
        val out = render(TemplateLocale.BG)
        out.subject shouldBe "Нова парола за Tax Filler"
        out.html shouldContain "href=\"$link\""
        out.text shouldContain link
        listOf(out.html, out.text).forEach { it shouldContain "30 минути" }
    }

    @Test
    fun `renders in English with the link in the button and in plain text`() {
        val out = render(TemplateLocale.EN)
        out.subject shouldBe "Reset your Tax Filler password"
        out.html shouldContain "href=\"$link\""
        out.text shouldContain link
        listOf(out.html, out.text).forEach { it shouldContain "30 minutes" }
    }

    @Test
    fun `no subject or body names the account, and no leftover placeholder remains`() {
        TemplateLocale.entries.forEach {
            val out = render(it)
            listOf(out.subject, out.html, out.text).forEach { part ->
                part shouldNotContain "{{"
                part shouldNotContain "@"
            }
            out.subject shouldNotContain "token"
        }
    }
}
