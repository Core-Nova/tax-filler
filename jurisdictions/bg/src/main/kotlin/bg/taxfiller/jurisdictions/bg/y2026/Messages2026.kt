package bg.taxfiller.jurisdictions.bg.y2026

import bg.taxfiller.jurisdictions.bg.model.Text
import com.fasterxml.jackson.databind.ObjectMapper
import com.fasterxml.jackson.module.kotlin.registerKotlinModule

/**
 * Texts of the 2026 issues, missing details and explanation steps, read from the pack's `messages.yaml` in both
 * languages. Wording is data, not code. Built once per pack (see [Bg2026Calculator]) and shared by every run.
 */
class Messages2026 private constructor(
    private val sections: Sections,
) {
    private class Sections(
        val issues: Map<String, Text>,
        val details: Map<String, Text>,
        val steps: Map<String, Text>,
        val income: Map<String, Text>,
        val templates: Map<String, Text>,
        /** The texts of the printed return (CY15); read by the form printer, not by the calculator. */
        val pdf: Map<String, Text> = emptyMap(),
        /** The country wording of the app's screens (CY18); served by the engine as it is, not read here. */
        val ui: Map<String, Any> = emptyMap(),
    )

    /** Reads messages files. */
    companion object {
        /** The file of a pack that holds the texts. */
        const val FILE = "messages.yaml"

        /** The messages of a pack's `messages.yaml` (its bytes); fails with the reason when the file is malformed. */
        fun parse(bytes: ByteArray): Messages2026 {
            val tree: Any =
                org.yaml.snakeyaml
                    .Yaml()
                    .load(bytes.inputStream().reader(Charsets.UTF_8))
            return Messages2026(ObjectMapper().registerKotlinModule().convertValue(tree, Sections::class.java))
        }
    }

    fun issue(code: String): Text = sections.issues[code] ?: error("no text for issue $code")

    /** The text of an issue with its `{name}` placeholders filled in (an amount the person needs to see). */
    fun issue(
        code: String,
        values: Map<String, String>,
    ): Text = filled(issue(code), values)

    fun detail(key: String): Text = sections.details[key] ?: fill("detail_missing", "key" to key)

    fun field(
        docType: String,
        field: String,
    ): Text = fill("field_missing", "field" to field, "docType" to docType)

    fun step(id: String): Text = sections.steps[id] ?: error("no text for step $id")

    /** The label of a step with its `{name}` placeholders filled in. */
    fun step(
        id: String,
        values: Map<String, String>,
    ): Text = filled(step(id), values)

    private fun filled(
        text: Text,
        values: Map<String, String>,
    ): Text {
        val pairs = values.toList().toTypedArray()
        return Text(replace(text.bg, pairs), replace(text.en, pairs))
    }

    fun stepIncome(category: String): Text = sections.income[category] ?: error("no text for income $category")

    /** The label of a relief line: its own text in `steps` (`relief.<key>`), else the generic template with the key. */
    fun stepRelief(key: String): Text = sections.steps["relief.$key"] ?: fill("relief", "key" to key)

    private fun fill(
        template: String,
        vararg values: Pair<String, String>,
    ): Text {
        val t = sections.templates[template] ?: error("no template $template")
        return Text(replace(t.bg, values), replace(t.en, values))
    }

    private fun replace(
        text: String,
        values: Array<out Pair<String, String>>,
    ): String = values.fold(text) { acc, (k, v) -> acc.replace("{$k}", v) }
}
