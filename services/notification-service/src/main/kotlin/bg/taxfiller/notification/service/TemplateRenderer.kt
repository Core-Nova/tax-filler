package bg.taxfiller.notification.service

import bg.taxfiller.notification.model.EmailLayout
import bg.taxfiller.notification.model.EmailTemplate
import bg.taxfiller.notification.model.ParamKind
import bg.taxfiller.notification.model.RenderedEmail
import bg.taxfiller.notification.model.TemplateLocale

/** The `{{name}}` syntax shared by the renderer and the linter. */
object Placeholders {
    val PATTERN = Regex("""\{\{([^{}]*)}}""")
    val VALID_NAME = Regex("^[a-z][a-z0-9_]*$")

    /** Names the layout fills itself; a template parameter may not use them. */
    val LAYOUT_NAMES = setOf("content", "subject", "footer", "lang")

    /**
     * A section (V15): `{{#name}}...{{/name}}` is printed when the optional param `name` was given and left out when it was
     * not. Sections do not nest.
     */
    val SECTION = Regex("""\{\{#([a-z][a-z0-9_]*)}}(.*?)\{\{/\1}}""", RegexOption.DOT_MATCHES_ALL)

    /** Every name in [text], placeholders and section markers alike (`#name` and `/name` count as `name`). */
    fun namesIn(text: String): List<String> =
        PATTERN
            .findAll(text)
            .map { it.groupValues[1].removePrefix("#").removePrefix("/") }
            .toList()

    /** The names that open a section in [text]. */
    fun sectionsIn(text: String): List<String> = SECTION.findAll(text).map { it.groupValues[1] }.toList()

    /** [text] without its sections: what a reader gets when no optional param is given. */
    fun withoutSections(text: String): String = SECTION.replace(text, "")

    /** Keeps the body of each section whose name is in [given] and drops the others, markers included. */
    fun resolveSections(
        text: String,
        given: Set<String>,
    ): String = SECTION.replace(text) { if (it.groupValues[1] in given) it.groupValues[2] else "" }

    /** One pass over [text]: a value that itself contains braces is never looked at again. */
    fun fill(
        text: String,
        values: Map<String, String>,
    ): String =
        PATTERN.replace(text) {
            values[it.groupValues[1]] ?: error("unresolved placeholder in template")
        }
}

/** Fills a template and the shared layout with already validated parameter values. */
class TemplateRenderer(
    private val layout: EmailLayout,
) {
    fun render(
        template: EmailTemplate,
        locale: TemplateLocale,
        params: Map<String, String>,
    ): RenderedEmail {
        val subject = Placeholders.fill(template.subjects.getValue(locale), params)
        val body = template.bodies.getValue(locale)
        val footer = layout.footers.getValue(locale)
        val innerHtml =
            Placeholders
                .fill(
                    Placeholders.resolveSections(body.html, params.keys),
                    params.mapValues { (name, value) -> htmlValue(template.params[name]?.kind, value) },
                ).replace(BUTTON_CLASS, "style=\"${layout.buttonStyle}\"")
        val html =
            Placeholders.fill(
                layout.html,
                mapOf("lang" to locale.code, "subject" to escapeHtml(subject), "content" to innerHtml.trim(), "footer" to footer.html),
            )
        val text =
            Placeholders.fill(
                layout.text,
                mapOf(
                    "content" to
                        Placeholders
                            .fill(
                                Placeholders.resolveSections(body.text, params.keys),
                                params.mapValues { (name, value) ->
                                    textValue(template.params[name]?.kind, value)
                                },
                            ).trim(),
                    "footer" to footer.text,
                ),
            )
        return RenderedEmail(subject, html, text)
    }

    /** Counts become list items; every other value is escaped text. */
    private fun htmlValue(
        kind: ParamKind?,
        value: String,
    ): String =
        if (kind == ParamKind.COUNTS) {
            countLines(
                value,
            ).joinToString("") { (count, label) -> "<li style=\"margin:0 0 4px 0;\">${escapeHtml(label)}: <strong>$count</strong></li>" }
        } else {
            escapeHtml(value)
        }

    private fun textValue(
        kind: ParamKind?,
        value: String,
    ): String = if (kind == ParamKind.COUNTS) countLines(value).joinToString("\n") { (count, label) -> "- $label: $count" } else value

    private fun countLines(value: String): List<Pair<String, String>> =
        value.split('\n').map {
            it.substringBefore('\t') to
                it.substringAfter('\t')
        }

    private fun escapeHtml(value: String): String =
        value
            .replace("&", "&amp;")
            .replace("<", "&lt;")
            .replace(">", "&gt;")
            .replace("\"", "&quot;")
            .replace("'", "&#39;")

    private companion object {
        const val BUTTON_CLASS = "class=\"btn\""
    }
}
