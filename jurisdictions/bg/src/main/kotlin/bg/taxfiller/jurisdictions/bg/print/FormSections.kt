package bg.taxfiller.jurisdictions.bg.print

import com.fasterxml.jackson.databind.JsonNode

/** One printed row: both labels as the form model gave them and the value already formatted for the page. */
internal data class FormRowView(
    val labelBg: String,
    val labelEn: String,
    val value: String,
)

/** A part of the main form or an appendix, with its rows in model order. */
internal data class FormSection(
    val titleBg: String,
    val titleEn: String,
    val rows: List<FormRowView>,
    /** `main.<part>`, `att.<id>`, `app.<id>` or `other`. */
    val key: String = "",
)

/**
 * Groups the `formRows` of a computation into sections by the stable row code (`main.<part>.<name>`,
 * `app<id>.<name>`). Only layout: no value is read for any purpose but printing it. When the computation names the
 * appendices of Part III (`appendices`), only those appendices are printed, as the form's own header lists them; a
 * computation without that list prints every appendix it has rows for.
 */
internal object FormSections {
    private val MAIN = Regex("^main\\.([A-Za-z0-9]+)\\.")
    private val ATTACHMENT = Regex("^att([A-Za-z0-9]+)\\.")
    private val APPENDIX = Regex("^app([A-Za-z0-9]+)\\.")

    fun from(
        computation: JsonNode,
        currency: String,
    ): List<FormSection> {
        val grouped = linkedMapOf<String, MutableList<FormRowView>>()
        val titles = mutableMapOf<String, Pair<String, String>>()
        val listed = computation["appendices"]?.takeIf { it.isArray }?.map { it.asText() }?.toSet()
        for (row in computation["formRows"] ?: return emptyList()) {
            val code = row["code"]?.asText().orEmpty()
            val (key, title) = classify(code)
            if (listed != null && key.startsWith("app.") && key.removePrefix("app.") !in listed) continue
            titles.putIfAbsent(key, title)
            grouped.getOrPut(key) { mutableListOf() } += view(row, currency)
        }
        return grouped.map { (key, rows) -> FormSection(titles.getValue(key).first, titles.getValue(key).second, rows, key) }
    }

    private fun classify(code: String): Pair<String, Pair<String, String>> {
        MAIN.find(code)?.let {
            val part = it.groupValues[1]
            return "main.$part" to ("Част $part" to "Part $part")
        }
        ATTACHMENT.find(code)?.let {
            val id = it.groupValues[1]
            return "att.$id" to ("Справка или декларация, образец $id" to "Statement or declaration, form $id")
        }
        APPENDIX.find(code)?.let {
            val id = it.groupValues[1]
            return "app.$id" to ("Приложение № $id" to "Appendix No. $id")
        }
        return "other" to ("Други редове" to "Other rows")
    }

    private fun view(
        row: JsonNode,
        currency: String,
    ): FormRowView {
        val label = row["label"]
        return FormRowView(
            labelBg = label?.get("bg")?.asText().orEmpty(),
            labelEn = label?.get("en")?.asText().orEmpty(),
            value = BgMoney.format(row["value"]?.asText().orEmpty(), currency),
        )
    }
}
