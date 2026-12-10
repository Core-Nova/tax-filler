package bg.taxfiller.notification.service

import bg.taxfiller.notification.model.EmailLayout
import bg.taxfiller.notification.model.EmailTemplate
import bg.taxfiller.notification.model.TemplateLocale

/**
 * Static checks on templates, used by the build test: every placeholder is an allowed parameter,
 * every allowed parameter is used, and nothing in a template points at tax data.
 */
class TemplateLinter(
    private val layout: EmailLayout,
    private val renderer: TemplateRenderer,
) {
    fun lint(template: EmailTemplate): List<String> = paramProblems(template) + contentProblems(template) + renderProblems(template)

    private fun paramProblems(template: EmailTemplate): List<String> {
        val problems = mutableListOf<String>()
        val used = usedPlaceholders(template)
        template.params.keys.forEach { name ->
            if (!Placeholders.VALID_NAME.matches(name) ||
                name in Placeholders.LAYOUT_NAMES
            ) {
                problems += "${template.name}: bad param name '$name'"
            }
            if (name !in used) problems += "${template.name}: param '$name' is never used"
        }
        problems += bodiesMissingParams(template)
        (used - template.params.keys).forEach { problems += "${template.name}: placeholder '$it' is not in params.yaml" }
        return problems
    }

    /** A param that one language or one format leaves out would mean the two versions say different things. */
    private fun bodiesMissingParams(template: EmailTemplate): List<String> =
        template.bodies.flatMap { (locale, body) ->
            listOf("html" to body.html, "txt" to body.text).flatMap { (format, text) ->
                (
                    template.params.keys -
                        Placeholders
                            .namesIn(
                                text,
                            ).toSet()
                ).map { "${template.name}/${locale.code}.$format: param '$it' is not used" }
            }
        }

    private fun usedPlaceholders(template: EmailTemplate): Set<String> {
        val texts = template.subjects.values + template.bodies.values.flatMap { listOf(it.html, it.text) }
        return texts.flatMap(Placeholders::namesIn).toSet()
    }

    private fun contentProblems(template: EmailTemplate): List<String> {
        val texts = template.subjects.values + template.bodies.values.flatMap { listOf(it.html, it.text) } + layoutTexts()
        val names = template.params.keys + usedPlaceholders(template)
        val inNames =
            names
                .filter { name ->
                    SUSPICIOUS_NAME_PARTS.any { name.contains(it) }
                }.map { "${template.name}: suspicious key '$it'" }
        val inText =
            texts
                .flatMap { text ->
                    SUSPICIOUS_WORD.findAll(text).map { it.value }.toList()
                }.distinct()
                .map { "${template.name}: suspicious word '$it'" }
        return inNames + inText
    }

    private fun layoutTexts(): List<String> = listOf(layout.html, layout.text) + layout.footers.values.flatMap { listOf(it.html, it.text) }

    private fun renderProblems(template: EmailTemplate): List<String> =
        TemplateLocale.entries.mapNotNull { locale ->
            try {
                val rendered = renderer.render(template, locale, template.params.mapValues { it.value.sample })
                leftovers(rendered.html, rendered.text, rendered.subject)?.let { "${template.name}/${locale.code}: $it" }
            } catch (e: IllegalStateException) {
                "${template.name}/${locale.code}: ${e.message}"
            }
        }

    private fun leftovers(vararg texts: String): String? =
        if (texts.any {
                "{{" in it || "}}" in it
            }
        ) {
            "unfilled braces after rendering"
        } else {
            null
        }

    private companion object {
        val SUSPICIOUS_NAME_PARTS = listOf("amount", "egn", "iban", "income", "salary", "tax_id")
        val SUSPICIOUS_WORD = TaxDataWords.PATTERN
    }
}

/** Words that point at tax data; no notice text (e-mail template or catalogue entry) may contain them. */
object TaxDataWords {
    val PATTERN =
        Regex(
            "(?<![\\p{L}\\p{N}_])(amounts?|egn|iban|income|salary|егн|доход\\p{L}*|сума|сумата|суми|заплата)(?![\\p{L}\\p{N}_])",
            RegexOption.IGNORE_CASE,
        )
}
