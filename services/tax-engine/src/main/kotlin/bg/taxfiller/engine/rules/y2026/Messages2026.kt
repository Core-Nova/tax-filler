package bg.taxfiller.engine.rules.y2026

import bg.taxfiller.engine.PackKey
import bg.taxfiller.engine.Text
import com.fasterxml.jackson.databind.ObjectMapper
import com.fasterxml.jackson.module.kotlin.registerKotlinModule

/**
 * Texts of the 2026 issues, missing details and explanation steps, read from
 * `rulepacks/BG/2026/messages.yaml` in both languages. Wording is data, not code.
 */
object Messages2026 {
    /** The BG/2026 pack's messages (a string: calculator sources hold no year number, see NoNumbersInCalculatorTest). */
    private const val FILE = "/${PackKey.ROOT}/BG/2026/messages.yaml"

    private class Sections(
        val issues: Map<String, Text>,
        val details: Map<String, Text>,
        val steps: Map<String, Text>,
        val income: Map<String, Text>,
        val templates: Map<String, Text>,
    )

    private val sections: Sections by lazy {
        val stream =
            Messages2026::class.java.getResourceAsStream(FILE)
                ?: throw IllegalStateException("$FILE is missing")
        val tree: Any =
            stream.use {
                org.yaml.snakeyaml
                    .Yaml()
                    .load(it.reader(Charsets.UTF_8))
            }
        ObjectMapper().registerKotlinModule().convertValue(tree, Sections::class.java)
    }

    fun issue(code: String): Text = sections.issues[code] ?: error("no text for issue $code")

    /** The text of an issue with its `{name}` placeholders filled in (an amount the person needs to see). */
    fun issue(
        code: String,
        values: Map<String, String>,
    ): Text {
        val t = issue(code)
        val pairs = values.toList().toTypedArray()
        return Text(replace(t.bg, pairs), replace(t.en, pairs))
    }

    fun detail(key: String): Text = sections.details[key] ?: fill("detail_missing", "key" to key)

    fun field(
        docType: String,
        field: String,
    ): Text = fill("field_missing", "field" to field, "docType" to docType)

    fun step(id: String): Text = sections.steps[id] ?: error("no text for step $id")

    fun stepIncome(category: String): Text = sections.income[category] ?: error("no text for income $category")

    fun stepRelief(key: String): Text = fill("relief", "key" to key)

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
