package bg.taxfiller.notification

import bg.taxfiller.notification.model.EmailTemplate
import bg.taxfiller.notification.model.ParamKind
import bg.taxfiller.notification.model.ParamSpec
import bg.taxfiller.notification.model.TemplateBody
import bg.taxfiller.notification.model.TemplateLocale
import bg.taxfiller.notification.service.TemplateLinter
import io.kotest.matchers.collections.shouldBeEmpty
import io.kotest.matchers.collections.shouldNotBeEmpty
import io.kotest.matchers.shouldBe
import io.kotest.matchers.string.shouldNotBeBlank
import org.junit.jupiter.api.Test

/**
 * U15: the whole catalogue of e-mail templates, rendered in both languages with each template's sample
 * values. Every message has a subject and both bodies, no unresolved placeholder, a language of its own, and
 * no tax data: no amount with a currency, no personal or bank number, no income or tax figure.
 */
class EveryTemplateMessageTest {
    private val repo = RealTemplates.repository
    private val linter = TemplateLinter(repo.layout(), RealTemplates.renderer)

    private data class Message(
        val template: String,
        val locale: TemplateLocale,
        val parts: Map<String, String>,
    )

    private fun messages(): List<Message> =
        repo.all().shouldNotBeEmpty().flatMap { template ->
            TemplateLocale.entries.map { locale ->
                val out =
                    RealTemplates.renderer.render(
                        template,
                        locale,
                        RealTemplates.validator.validate(template, template.sampleParams()),
                    )
                Message(template.name, locale, mapOf("subject" to out.subject, "html" to out.html, "text" to out.text))
            }
        }

    @Test
    fun `every template has a subject, an html and a plain text body in both languages`() {
        repo.all().forEach { template ->
            template.subjects.keys shouldBe TemplateLocale.entries.toSet()
            template.bodies.keys shouldBe TemplateLocale.entries.toSet()
        }
        messages().forEach { m -> m.parts.forEach { (part, text) -> text.shouldNotBeBlank() } }
    }

    @Test
    fun `no rendered message has an unresolved placeholder or a leaked null`() {
        val leftovers = listOf("{{", "}}", "\${", "undefined")
        val nullWord = Regex("(?<![\\p{L}\\p{N}_])null(?![\\p{L}\\p{N}_])")
        val problems =
            messages().flatMap { m ->
                m.parts.flatMap { (part, text) ->
                    val found = leftovers.filter { it in text } + listOfNotNull("null".takeIf { nullWord.containsMatchIn(text) })
                    found.map { "${m.template}/${m.locale.code}.$part has '$it'" }
                }
            }
        problems.shouldBeEmpty()
    }

    @Test
    fun `the Bulgarian version is in Cyrillic and differs from the English one`() {
        val cyrillic = Regex("\\p{IsCyrillic}")
        repo.all().forEach { template ->
            val bg = template.subjects.getValue(TemplateLocale.BG)
            val en = template.subjects.getValue(TemplateLocale.EN)
            cyrillic.containsMatchIn(bg) shouldBe true
            cyrillic.containsMatchIn(en) shouldBe false
            (bg != en) shouldBe true
            val bodyBg = template.bodies.getValue(TemplateLocale.BG)
            val bodyEn = template.bodies.getValue(TemplateLocale.EN)
            cyrillic.containsMatchIn(bodyBg.text) shouldBe true
            cyrillic.containsMatchIn(bodyEn.text) shouldBe false
            (bodyBg.html != bodyEn.html && bodyBg.text != bodyEn.text) shouldBe true
        }
    }

    @Test
    fun `no rendered message holds an amount, a personal number, an account number or a tax figure`() {
        val patterns =
            mapOf(
                "amount with currency" to
                    Regex("\\d[\\d .,]*\\s?(лв|BGN|EUR|USD|GBP|евро|€|\\$)|(€|\\$|£)\\s?\\d", RegexOption.IGNORE_CASE),
                "ten-digit number" to Regex("(?<!\\d)\\d{10}(?!\\d)"),
                "iban" to Regex("\\b[A-Z]{2}\\d{2}[ ]?[A-Z0-9]{4}[ ]?\\d{4}[ ]?\\d{2}[A-Z0-9 ]{0,20}\\b"),
                "percentage" to Regex("\\d\\s?%"),
            )
        val problems =
            messages().flatMap { m ->
                // the html part is skipped for percentages: the layout's CSS has widths like 100%
                m.parts.flatMap { (part, text) ->
                    patterns
                        .filterKeys {
                            part != "html" || it != "percentage"
                        }.filterValues { it.containsMatchIn(text) }
                        .keys
                        .map { "${m.template}/${m.locale.code}.$part: $it" }
                }
            }
        problems.shouldBeEmpty()
    }

    @Test
    fun `no template or layout text names tax data and only listed variables are used`() {
        repo.all().forEach { linter.lint(it) shouldBe emptyList() }
    }

    @Test
    fun `a template that declares a variable named like tax data is rejected by the lint`() {
        listOf("amount", "egn", "iban", "income", "tax_id", "salary").forEach { name ->
            val spec = mapOf(name to ParamSpec(name, ParamKind.LINK, "https://localhost/x"))
            val bodies = TemplateLocale.entries.associateWith { TemplateBody("{{$name}}", "{{$name}}") }
            val bad = EmailTemplate("bad", TemplateLocale.entries.associateWith { "subject" }, spec, bodies)
            linter.lint(bad).any { it.contains("suspicious key '$name'") } shouldBe true
        }
    }
}
