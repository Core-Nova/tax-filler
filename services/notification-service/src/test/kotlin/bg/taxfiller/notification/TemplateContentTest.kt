package bg.taxfiller.notification

import bg.taxfiller.notification.model.EmailTemplate
import bg.taxfiller.notification.model.ParamKind
import bg.taxfiller.notification.model.ParamSpec
import bg.taxfiller.notification.model.TemplateBody
import bg.taxfiller.notification.model.TemplateLocale
import bg.taxfiller.notification.service.Placeholders
import bg.taxfiller.notification.service.TemplateLinter
import io.kotest.matchers.collections.shouldContain
import io.kotest.matchers.collections.shouldContainAll
import io.kotest.matchers.collections.shouldNotBeEmpty
import io.kotest.matchers.shouldBe
import io.kotest.matchers.string.shouldContain
import io.kotest.matchers.string.shouldNotContain
import org.junit.jupiter.api.Test

/** The build test: every template, in both languages, renders with its sample params and passes the lint. */
class TemplateContentTest {
    private val repo = RealTemplates.repository
    private val linter = TemplateLinter(repo.layout(), RealTemplates.renderer)

    @Test
    fun `the required templates exist`() {
        repo.all().map { it.name } shouldContainAll
            listOf(
                "verify_email",
                "welcome",
                "password_reset",
                "password_changed",
                "delegation_invitation",
                "break_glass_opened",
                "firm_invitation",
                "portal_invitation",
                "firm_join_existing",
                "email_change_confirm",
                "email_changed_notice",
                "new_sign_in",
                "two_factor_changed",
                "sign_in_method_changed",
                "document_ready",
                "return_unfinished",
                "deadline_reminder",
                "notification_digest",
                "documents_requested",
                "return_awaiting_approval",
                "client_approval_request",
                "approval_code",
                "meeting_invite",
                "meeting_cancelled",
                "terms_changed",
                "accountant_terms_changed",
                "account_inactivity_warning",
                "draft_deletion_warning",
            )
    }

    @Test
    fun `every template passes the lint`() {
        repo.all().forEach { linter.lint(it) shouldBe emptyList() }
    }

    @Test
    fun `every template renders in both languages without leftover placeholders`() {
        repo.all().shouldNotBeEmpty().forEach { template ->
            TemplateLocale.entries.forEach { locale ->
                val out =
                    RealTemplates.renderer.render(
                        template,
                        locale,
                        RealTemplates.validator.validate(template, template.sampleParams()),
                    )
                listOf(out.subject, out.html, out.text).forEach {
                    it shouldNotContain "{{"
                    it shouldNotContain "}}"
                }
                out.html shouldContain "lang=\"${locale.code}\""
                out.html shouldNotContain "<img"
                out.html shouldNotContain "class=\"btn\""
            }
        }
    }

    @Test
    fun `layout has one 600 pixel column and an Indigo button`() {
        repo.layout().html shouldContain "max-width:600px"
        repo.layout().buttonStyle shouldContain "#4338CA"
        val rendered =
            RealTemplates.renderer.render(
                repo.find("verify_email")!!,
                TemplateLocale.BG,
                mapOf(
                    "link" to "https://app.taxfiller.localhost/x",
                ),
            )
        Regex("background-color:#4338CA;color:#ffffff").findAll(rendered.html).count() shouldBe 1
    }

    @Test
    fun `verify_email subject is the agreed Bulgarian text and no copy has exclamation marks in Bulgarian`() {
        repo.find("verify_email")!!.subjects.getValue(TemplateLocale.BG) shouldBe "Потвърдете имейла си"
        repo.all().forEach { t ->
            val bg = t.bodies.getValue(TemplateLocale.BG)
            listOf(t.subjects.getValue(TemplateLocale.BG), bg.html, bg.text).forEach { it shouldNotContain "!" }
        }
    }

    private fun template(
        params: Map<String, ParamSpec>,
        vararg texts: String,
    ): EmailTemplate {
        val bodies = TemplateLocale.entries.associateWith { TemplateBody(texts.joinToString(" "), texts.joinToString(" ")) }
        return EmailTemplate("bad", TemplateLocale.entries.associateWith { "subject" }, params, bodies)
    }

    private fun link(name: String = "link") = name to ParamSpec(name, ParamKind.LINK, "https://localhost/x")

    @Test
    fun `lint fails on a placeholder that is not in params`() {
        linter.lint(template(mapOf(link()), "{{link}} {{other}}")) shouldContain "bad: placeholder 'other' is not in params.yaml"
    }

    @Test
    fun `lint fails on a param that is never used`() {
        linter.lint(template(mapOf(link(), link("extra")), "{{link}}")) shouldContain "bad: param 'extra' is never used"
    }

    @Test
    fun `lint fails on suspicious keys and words`() {
        val problems = linter.lint(template(mapOf(link("amount_due")), "{{amount_due}} your income, ЕГН"))
        problems.any { it.contains("suspicious key 'amount_due'") } shouldBe true
        problems.any { it.contains("suspicious word 'income'") } shouldBe true
        problems.any { it.contains("suspicious word 'ЕГН'") } shouldBe true
    }

    private fun optionalLink(name: String) = name to ParamSpec(name, ParamKind.LINK, "https://localhost/o", optional = true)

    @Test
    fun `lint fails on an optional param outside a section and on a section of a required param`() {
        val outside = linter.lint(template(mapOf(link(), optionalLink("extra")), "{{link}} {{extra}}"))
        outside.any { it.contains("optional param 'extra' is outside a section") } shouldBe true
        val required = linter.lint(template(mapOf(link()), "{{#link}}{{link}}{{/link}}"))
        required.any { it.contains("section 'link' is not an optional param") } shouldBe true
    }

    @Test
    fun `lint passes an optional param inside its section`() {
        linter.lint(template(mapOf(link(), optionalLink("extra")), "{{link}} {{#extra}}see {{extra}}{{/extra}}")) shouldBe emptyList()
    }

    @Test
    fun `a section is printed with its param and left out without it`() {
        val text = "a {{#extra}}b {{extra}} {{/extra}}c"
        Placeholders.resolveSections(text, setOf("extra")) shouldBe "a b {{extra}} c"
        Placeholders.resolveSections(text, emptySet()) shouldBe "a c"
        Placeholders.namesIn(text) shouldContainAll listOf("extra")
    }

    @Test
    fun `placeholders are filled in one pass`() {
        Placeholders.fill("{{a}}", mapOf("a" to "{{b}}", "b" to "x")) shouldBe "{{b}}"
    }
}
