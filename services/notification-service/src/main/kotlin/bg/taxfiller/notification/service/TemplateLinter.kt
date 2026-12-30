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
    fun lint(template: EmailTemplate): List<String> =
        paramProblems(template) + sectionProblems(template) + contentProblems(template) + renderProblems(template)

    /**
     * V15: a section opens on an optional param, an optional param is printed only inside a section (so leaving the
     * optional params out never leaves a placeholder), and the subject has no optional part.
     */
    private fun sectionProblems(template: EmailTemplate): List<String> {
        val optional =
            template.params.values
                .filter { it.optional }
                .map { it.name }
                .toSet()
        val bodies =
            template.bodies.flatMap { (locale, body) ->
                listOf("${locale.code}.html" to body.html, "${locale.code}.txt" to body.text)
            }
        val problems = mutableListOf<String>()
        bodies.forEach { (file, text) ->
            Placeholders.sectionsIn(text).filter { it !in optional }.forEach {
                problems += "${template.name}/$file: section '$it' is not an optional param"
            }
            Placeholders.namesIn(Placeholders.withoutSections(text)).filter { it in optional }.distinct().forEach {
                problems += "${template.name}/$file: optional param '$it' is outside a section"
            }
        }
        template.subjects.values.flatMap(Placeholders::namesIn).filter { it in optional }.distinct().forEach {
            problems += "${template.name}: optional param '$it' in a subject"
        }
        return problems
    }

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

    /** Renders with every sample, and when the template has optional params, without them and with each group alone. */
    private fun renderProblems(template: EmailTemplate): List<String> {
        val all = template.params.mapValues { it.value.sample }
        val required = template.params.filterValues { !it.optional }.mapValues { it.value.sample }
        val groups =
            template.params.values
                .filter { it.optional }
                .groupBy { it.group }
                .values
                .map { group -> required + group.associate { it.name to it.sample } }
        val sets = (listOf(all, required) + groups).distinct()
        return sets.flatMap { params -> TemplateLocale.entries.mapNotNull { locale -> renderProblem(template, locale, params) } }
    }

    private fun renderProblem(
        template: EmailTemplate,
        locale: TemplateLocale,
        params: Map<String, String>,
    ): String? =
        try {
            val rendered = renderer.render(template, locale, params)
            leftovers(rendered.html, rendered.text, rendered.subject)?.let { "${template.name}/${locale.code}: $it" }
        } catch (e: IllegalStateException) {
            "${template.name}/${locale.code}: ${e.message}"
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
