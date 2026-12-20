package bg.taxfiller.notification

import bg.taxfiller.notification.model.RefusalCode
import bg.taxfiller.notification.model.RefusedException
import bg.taxfiller.notification.model.RenderedEmail
import bg.taxfiller.notification.model.TemplateLocale
import io.kotest.assertions.throwables.shouldThrow
import io.kotest.matchers.collections.shouldContainExactlyInAnyOrder
import io.kotest.matchers.shouldBe
import io.kotest.matchers.string.shouldContain
import io.kotest.matchers.string.shouldNotContain
import org.junit.jupiter.api.Test

/**
 * V15: the `verify_email` template names the terms and privacy-notice versions the account accepted, each with a link to
 * its public text, in both languages and both formats; without them (an account with no recorded consent) the mail is
 * the plain verification mail, with no gap and no leftover marker.
 */
class VerifyEmailTemplateTest {
    private val template = RealTemplates.repository.find("verify_email")!!
    private val link = "https://app.taxfiller.localhost/verify-email?token=abc_DEF-123"
    private val termsLink = "https://app.taxfiller.localhost/legal/terms"
    private val privacyLink = "https://app.taxfiller.localhost/legal/privacy"
    private val versions =
        mapOf("terms_version" to "2027-01", "terms_link" to termsLink, "privacy_version" to "2027-02", "privacy_link" to privacyLink)

    private fun render(
        locale: TemplateLocale,
        params: Map<String, String>,
    ): RenderedEmail = RealTemplates.renderer.render(template, locale, RealTemplates.validator.validate(template, params))

    @Test
    fun `link is required and the four version params are optional`() {
        template.params.keys shouldContainExactlyInAnyOrder listOf("link", "terms_version", "terms_link", "privacy_version", "privacy_link")
        template.params.getValue("link").optional shouldBe false
        versions.keys.forEach { template.params.getValue(it).optional shouldBe true }
    }

    @Test
    fun `with the versions, both languages and both formats name each version with its link`() {
        val expected =
            mapOf(
                TemplateLocale.BG to listOf("общите условия, версия 2027-01", "уведомлението за поверителност, версия 2027-02"),
                TemplateLocale.EN to listOf("terms of service, version 2027-01", "privacy notice, version 2027-02"),
            )
        expected.forEach { (locale, phrases) ->
            val out = render(locale, versions + ("link" to link))
            phrases.forEach { phrase -> listOf(out.html, out.text).forEach { it shouldContain phrase } }
            out.html shouldContain "href=\"$termsLink\""
            out.html shouldContain "href=\"$privacyLink\""
            out.text shouldContain "($termsLink)"
            out.text shouldContain "($privacyLink)"
            out.html shouldContain "href=\"$link\""
            listOf(out.subject, out.html, out.text).forEach { it shouldNotContain "{{" }
        }
    }

    @Test
    fun `without the versions, the mail is the plain verification mail`() {
        TemplateLocale.entries.forEach { locale ->
            val out = render(locale, mapOf("link" to link))
            listOf(out.html, out.text).forEach {
                it shouldNotContain "/legal/"
                it shouldNotContain "2027-01"
                it shouldNotContain "{{"
                it shouldNotContain "}}"
                it shouldContain link
            }
        }
        render(TemplateLocale.BG, mapOf("link" to link)).text shouldContain "$link\n\nВръзката важи 24 часа"
        render(TemplateLocale.EN, mapOf("link" to link)).text shouldContain "$link\n\nThe link is valid for 24 hours"
    }

    @Test
    fun `the subject does not change`() {
        render(TemplateLocale.BG, versions + ("link" to link)).subject shouldBe "Потвърдете имейла си"
        render(TemplateLocale.EN, mapOf("link" to link)).subject shouldBe "Confirm your email"
    }

    @Test
    fun `the version params come all together or not at all`() {
        shouldThrow<RefusedException> {
            RealTemplates.validator.validate(template, mapOf("link" to link, "terms_version" to "2027-01", "terms_link" to termsLink))
        }.refusal shouldBe RefusalCode.PARAM_MISSING
    }

    @Test
    fun `a version is a short label and a version link stays on an allowed host`() {
        listOf("2027 01", "<b>1</b>", "", "x".repeat(33), "-1").forEach {
            shouldThrow<RefusedException> {
                RealTemplates.validator.validate(template, versions + ("link" to link) + ("terms_version" to it))
            }.refusal shouldBe RefusalCode.PARAM_INVALID
        }
        shouldThrow<RefusedException> {
            RealTemplates.validator.validate(
                template,
                versions + ("link" to link) + ("privacy_link" to "https://evil.example/legal/privacy"),
            )
        }.refusal shouldBe RefusalCode.PARAM_INVALID
        RealTemplates.validator.validate(template, versions + ("link" to link) + ("terms_version" to "draft"))["terms_version"] shouldBe
            "draft"
    }
}
