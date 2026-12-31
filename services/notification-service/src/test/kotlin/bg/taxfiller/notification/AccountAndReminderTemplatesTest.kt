package bg.taxfiller.notification

import bg.taxfiller.notification.model.EmailCategory
import bg.taxfiller.notification.model.ParamKind
import bg.taxfiller.notification.model.TemplateLocale
import bg.taxfiller.notification.service.TemplateLinter
import io.kotest.matchers.collections.shouldContainExactlyInAnyOrder
import io.kotest.matchers.shouldBe
import io.kotest.matchers.string.shouldContain
import io.kotest.matchers.string.shouldNotContain
import org.junit.jupiter.api.Test

/** U06 to U09: the account and reminder e-mails carry a link (and a day) only, in both languages, and no tax data. */
class AccountAndReminderTemplatesTest {
    private val linter = TemplateLinter(RealTemplates.repository.layout(), RealTemplates.renderer)
    private val link = "https://app.taxfiller.localhost/somewhere?x=1"

    private val expectedParams =
        mapOf(
            "password_changed" to listOf("date", "link"),
            "email_change_confirm" to listOf("date", "link"),
            "email_changed_notice" to listOf("date", "link"),
            "new_sign_in" to listOf("date", "link"),
            "two_factor_changed" to listOf("date", "link"),
            "sign_in_method_changed" to listOf("date", "link"),
            "document_ready" to listOf("link"),
            "return_unfinished" to listOf("link"),
            "deadline_reminder" to listOf("date", "link"),
            "terms_changed" to listOf("date", "link", "close_link"),
            "accountant_terms_changed" to listOf("date", "link"),
            "account_inactivity_warning" to listOf("date", "link"),
            "draft_deletion_warning" to listOf("date", "link"),
        )

    /** Each link param gets its own address, so a test can tell them apart; `link` keeps [link]. */
    private fun link(name: String) = if (name == "link") link else "https://app.taxfiller.localhost/$name"

    private fun render(
        name: String,
        locale: TemplateLocale,
    ): bg.taxfiller.notification.model.RenderedEmail {
        val template = RealTemplates.repository.find(name)!!
        val params = template.params.mapValues { (name, spec) -> if (spec.kind == ParamKind.LINK) link(name) else "2026-11-16" }
        return RealTemplates.renderer.render(template, locale, RealTemplates.validator.validate(template, params))
    }

    @Test
    fun `each template takes only its date and link and passes the lint`() {
        expectedParams.forEach { (name, params) ->
            val template = RealTemplates.repository.find(name)!!
            template.params.keys.toList() shouldContainExactlyInAnyOrder params
            linter.lint(template) shouldBe emptyList()
        }
    }

    @Test
    fun `each template renders in both languages with the link twice and no address, name or amount`() {
        expectedParams.keys.forEach { name ->
            TemplateLocale.entries.forEach { locale ->
                val out = render(name, locale)
                out.html shouldContain "href=\"$link\""
                out.text shouldContain link
                listOf(out.subject, out.html, out.text).forEach {
                    it shouldNotContain "{{"
                    it shouldNotContain "@"
                    it shouldNotContain "€"
                    it shouldNotContain "лв"
                }
            }
        }
    }

    @Test
    fun `a security notice names the day and the Bulgarian copy has no exclamation mark`() {
        listOf("password_changed", "email_changed_notice", "new_sign_in", "two_factor_changed", "sign_in_method_changed").forEach { name ->
            TemplateLocale.entries.forEach { render(name, it).text shouldContain "16.11.2026" }
        }
        expectedParams.keys.forEach { render(it, TemplateLocale.BG).let { out -> out.text shouldNotContain "!" } }
    }

    @Test
    fun `the e-mail change confirmation names its last day, says it works once and that a sign-in confirms it`() {
        val bg = render("email_change_confirm", TemplateLocale.BG)
        val en = render("email_change_confirm", TemplateLocale.EN)
        listOf(bg, en).forEach { it.text shouldContain "16.11.2026" }
        bg.text shouldContain "само веднъж"
        bg.text shouldContain "влез в профила си"
        en.text shouldContain "works once"
        en.text shouldContain "sign in to your account"
    }

    @Test
    fun `the notice to the old address takes no address of any kind`() {
        val template = RealTemplates.repository.find("email_changed_notice")!!
        template.params.keys shouldBe setOf("date", "link")
        TemplateLocale.entries.forEach { locale ->
            val out = render("email_changed_notice", locale)
            listOf(out.subject, out.html, out.text).forEach { it shouldNotContain "example." }
        }
    }

    @Test
    fun `the reminders do not say what the document or the return contains`() {
        listOf("document_ready", "return_unfinished", "deadline_reminder").forEach { name ->
            TemplateLocale.entries.forEach { locale ->
                val out = render(name, locale)
                listOf("EGN", "ЕГН", "salary", "заплата", "employer", "работодател").forEach { out.text shouldNotContain it }
            }
        }
    }

    @Test
    fun `the terms notice is transactional, names the day the new version applies and says how to say no`() {
        val template = RealTemplates.repository.find("terms_changed")!!
        template.category shouldBe EmailCategory.TRANSACTIONAL
        render("terms_changed", TemplateLocale.BG).text shouldContain "16.11.2026"
        render("terms_changed", TemplateLocale.BG).text shouldContain "изтрий профила"
        render("terms_changed", TemplateLocale.EN).text shouldContain "16.11.2026"
        render("terms_changed", TemplateLocale.EN).text shouldContain "delete your account"
    }

    @Test
    fun `the terms notice links to the page where the contract is ended, in both languages and both formats`() {
        val close = link("close_link")
        TemplateLocale.entries.forEach { locale ->
            val out = render("terms_changed", locale)
            out.html shouldContain "href=\"$close\""
            out.text shouldContain close
        }
        render("terms_changed", TemplateLocale.BG).html shouldContain "Прекрати договора"
        render("terms_changed", TemplateLocale.BG).text shouldContain "прекратиш договора"
        render("terms_changed", TemplateLocale.EN).html shouldContain "End the contract"
        render("terms_changed", TemplateLocale.EN).text shouldContain "end the contract"
    }

    @Test
    fun `the terms notice names the three choices of the reader, the month they have, and fits a change that is not material`() {
        val bg = render("terms_changed", TemplateLocale.BG)
        val en = render("terms_changed", TemplateLocale.EN)
        listOf(bg.text, bg.html).forEach {
            it shouldContain "Да приемеш новата версия"
            it shouldContain "Да прекратиш договора без такса"
            it shouldContain "Да останеш на условията, действали преди промяната"
            it shouldContain "един месец от получаването на това съобщение"
            it shouldContain "Ако промяната засяга това, за което сме се договорили"
            it shouldNotContain "преди новата версия да влезе в сила"
            it shouldContain "най-рано един месец след това съобщение"
            it shouldNotContain "от тази дата ще те помолим"
        }
        listOf(en.text, en.html).forEach {
            it shouldContain "Accept the new version"
            it shouldContain "end the contract free of charge"
            it shouldContain "stay on the terms in force before the change"
            it shouldContain "one month from receiving this message"
            it shouldContain "If the change affects what we agreed"
            it shouldNotContain "before the new version applies"
            it shouldContain "no sooner than one month after this message"
            it shouldNotContain "from that day we will ask"
        }
    }

    @Test
    fun `V46 the accountant notice is transactional, names both documents and the way out before the day, not the consumer's month`() {
        RealTemplates.repository.find("accountant_terms_changed")!!.category shouldBe EmailCategory.TRANSACTIONAL
        TemplateLocale.entries.forEach { render("accountant_terms_changed", it).text shouldContain "16.11.2026" }
        render("accountant_terms_changed", TemplateLocale.BG).text.let {
            it shouldContain "условията за счетоводители и счетоводни кантори"
            it shouldContain "споразумението за обработване на данни"
            it shouldContain "можете да прекратите договора, преди промяната да започне да се прилага"
            it shouldContain "само съдружник"
            it shouldNotContain "един месец"
        }
        render("accountant_terms_changed", TemplateLocale.EN).text.let {
            it shouldContain "terms for accountants and accounting firms"
            it shouldContain "data processing addendum"
            it shouldContain "end the agreement before the change applies"
            it shouldContain "only a partner"
            it shouldNotContain "one month"
        }
    }

    @Test
    fun `V17 the deletion warnings are transactional, name the day and the link, and say nothing of the content`() {
        listOf("account_inactivity_warning", "draft_deletion_warning").forEach { name ->
            RealTemplates.repository.find(name)!!.category shouldBe EmailCategory.TRANSACTIONAL
            TemplateLocale.entries.forEach { locale ->
                val out = render(name, locale)
                out.text shouldContain "16.11.2026"
                out.text shouldContain link
                out.html shouldContain "href=\"$link\""
                listOf("EGN", "ЕГН", "salary", "заплата", "employer", "работодател").forEach { out.text shouldNotContain it }
            }
        }
        render("account_inactivity_warning", TemplateLocale.BG).text shouldContain "изтегли данните си"
        render("account_inactivity_warning", TemplateLocale.EN).text shouldContain "download your data"
        render("draft_deletion_warning", TemplateLocale.EN).text shouldContain "Your account stays"
    }
}
