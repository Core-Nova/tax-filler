package bg.taxfiller.notification

import bg.taxfiller.notification.model.RefusalCode
import bg.taxfiller.notification.model.RefusedException
import bg.taxfiller.notification.model.TemplateLocale
import io.kotest.assertions.throwables.shouldThrow
import io.kotest.matchers.collections.shouldContainExactlyInAnyOrder
import io.kotest.matchers.shouldBe
import io.kotest.matchers.string.shouldContain
import io.kotest.matchers.string.shouldNotContain
import org.junit.jupiter.api.Test

/**
 * AC07: the two mails of an approval link identity-service asks for: `client_approval_request` (the link and its last
 * day) and `approval_code` (a digit code, param kind `code`, which takes nothing but 6 to 8 digits).
 */
class ApprovalLinkTemplatesTest {
    private val request = RealTemplates.repository.find("client_approval_request")!!
    private val code = RealTemplates.repository.find("approval_code")!!
    private val link = "https://app.taxfiller.localhost/approve/abcDEF_-0123456789abcDEF_-0123456789abcDEF_-0123456789abcDEF_-01"

    @Test
    fun `the request has the link and the date, the code mail only the code`() {
        request.params.keys shouldContainExactlyInAnyOrder listOf("link", "date")
        code.params.keys shouldContainExactlyInAnyOrder listOf("code")
    }

    @Test
    fun `both render in both languages without leftovers, names or addresses`() {
        TemplateLocale.entries.forEach { locale ->
            val sent =
                RealTemplates.renderer.render(
                    request,
                    locale,
                    RealTemplates.validator.validate(request, mapOf("link" to link, "date" to "2026-12-25")),
                )
            sent.html shouldContain "href=\"$link\""
            sent.text shouldContain "25.12.2026"
            val mailed = RealTemplates.renderer.render(code, locale, RealTemplates.validator.validate(code, mapOf("code" to "042917")))
            listOf(mailed.html, mailed.text).forEach { it shouldContain "042917" }
            listOf(sent.subject, sent.html, sent.text, mailed.subject, mailed.html, mailed.text).forEach {
                it shouldNotContain "{{"
                it shouldNotContain "@"
            }
        }
    }

    @Test
    fun `a code is digits only`() {
        listOf("12345", "123456789", "12a456", "<b>1</b>", "1234 56", "").forEach {
            shouldThrow<RefusedException> { RealTemplates.validator.validate(code, mapOf("code" to it)) }.refusal shouldBe
                RefusalCode.PARAM_INVALID
        }
        RealTemplates.validator.validate(code, mapOf("code" to "00000000"))["code"] shouldBe "00000000"
    }
}
