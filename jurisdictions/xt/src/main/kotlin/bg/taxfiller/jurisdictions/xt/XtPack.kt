package bg.taxfiller.jurisdictions.xt

import bg.taxfiller.jurisdiction.JurisdictionPack
import bg.taxfiller.jurisdiction.LocalText
import bg.taxfiller.jurisdiction.PackParameter
import org.yaml.snakeyaml.Yaml
import java.math.BigDecimal

/** One number of `parameters.yaml`: its value, the provision it comes from and whether it is still to be verified. */
data class XtParameter(
    val value: BigDecimal,
    val legalRef: String,
    val provisional: Boolean,
)

/** One row of `form.yaml`: its code, label and the computation tree value it shows. */
data class XtFormRowSpec(
    val code: String,
    val label: LocalText,
    val from: String,
)

/**
 * The XT pack's files as the adapter reads them (`parameters.yaml`, `messages.yaml`, `form.yaml`). A missing or
 * malformed file is an [IllegalStateException]: tax-engine hands every pack to its adapter at start, so a bad pack stops
 * the service before it serves anything.
 */
class XtPack private constructor(
    val parameters: Map<String, XtParameter>,
    private val messages: Map<String, Map<String, LocalText>>,
    val formId: String,
    val formRows: List<XtFormRowSpec>,
) {
    /** The parameter [key]; fails when the pack lacks it. */
    fun parameter(key: String): XtParameter = parameters[key] ?: error("parameters.yaml has no $key")

    /** The text [key] of the messages [section]; fails when the pack lacks it. */
    fun text(
        section: String,
        key: String,
    ): LocalText = messages[section]?.get(key) ?: error("messages.yaml has no $section.$key")

    /** Reads packs. */
    companion object {
        /** Parses the files of [pack]. */
        fun of(pack: JurisdictionPack): XtPack {
            val parameters = section(yaml(pack, "parameters.yaml"), "parameters").mapValues { (key, raw) -> parameter(key, raw) }
            val messages = yaml(pack, "messages.yaml").mapValues { (name, raw) -> texts(name, raw) }
            val form = yaml(pack, "form.yaml")
            val rows = (form["rows"] as? List<*>).orEmpty().map(::row)
            check(rows.isNotEmpty()) { "form.yaml has no rows" }
            return XtPack(parameters, messages, form["formId"]?.toString() ?: error("form.yaml has no formId"), rows)
        }

        /** The language map of a `{ en: ... }` node. */
        fun localText(raw: Any?): LocalText {
            val map = raw as? Map<*, *> ?: error("a text is a map of language to text")
            return LocalText(map.entries.associate { (k, v) -> k.toString() to v.toString() })
        }

        private fun yaml(
            pack: JurisdictionPack,
            file: String,
        ): Map<String, Any?> {
            val bytes = pack.read(file) ?: error("the pack has no $file")
            val tree: Any? = Yaml().load(bytes.toString(Charsets.UTF_8))
            @Suppress("UNCHECKED_CAST")
            return tree as? Map<String, Any?> ?: error("$file is not a map")
        }

        private fun section(
            yaml: Map<String, Any?>,
            name: String,
        ): Map<String, Any?> {
            @Suppress("UNCHECKED_CAST")
            return yaml[name] as? Map<String, Any?> ?: error("no section $name")
        }

        private fun parameter(
            key: String,
            raw: Any?,
        ): XtParameter {
            val map = raw as? Map<*, *> ?: error("parameter $key is not a map")
            val value = map["value"]?.toString()?.toBigDecimalOrNull() ?: error("parameter $key has no decimal value")
            return XtParameter(value, map["legalRef"]?.toString() ?: error("parameter $key has no legalRef"), map["provisional"] == true)
        }

        private fun texts(
            name: String,
            raw: Any?,
        ): Map<String, LocalText> {
            val map = raw as? Map<*, *> ?: error("messages section $name is not a map")
            return map.entries.associate { (k, v) -> k.toString() to localText(v) }
        }

        private fun row(raw: Any?): XtFormRowSpec {
            val map = raw as? Map<*, *> ?: error("a form row is a map")
            return XtFormRowSpec(
                code = map["code"]?.toString() ?: error("a form row has no code"),
                label = localText(map["label"]),
                from = map["from"]?.toString() ?: error("a form row has no from"),
            )
        }
    }
}

/** The pack parameter [key] as libs/jurisdiction's [PackParameter]; null when the pack has none. */
internal fun XtPack.packParameter(key: String): PackParameter? = parameters[key]?.let { PackParameter(key, it.value, it.provisional) }
