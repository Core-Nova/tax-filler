package bg.taxfiller.notification.mapper

import bg.taxfiller.notification.model.TemplateLocale
import bg.taxfiller.notification.model.TextTemplate
import bg.taxfiller.notification.model.TextTemplates
import bg.taxfiller.notification.model.TextUse
import org.yaml.snakeyaml.LoaderOptions
import org.yaml.snakeyaml.Yaml
import org.yaml.snakeyaml.constructor.SafeConstructor

/** Turns `catalogue/texts.yaml` into [TextTemplates]; anything unexpected fails, so a bad file stops startup. */
class TextTemplateYamlMapper {
    fun templates(text: String): TextTemplates {
        val root = Yaml(SafeConstructor(LoaderOptions())).load<Any?>(text) as? Map<*, *> ?: error("texts must be a map")
        val texts = root["texts"] as? Map<*, *> ?: error("texts: missing")
        return TextTemplates(texts.entries.associate { (name, body) -> name.toString() to template(name.toString(), body) })
    }

    private fun template(
        name: String,
        raw: Any?,
    ): TextTemplate {
        val body = raw as? Map<*, *> ?: error("text $name must be a map")
        val use = TextUse.fromCode(body["use"].toString()) ?: error("text $name: unknown use")
        val params = (body["params"] as? List<*> ?: error("text $name: params must be a list")).map { it.toString() }.toSet()
        val bodies =
            TemplateLocale.entries.associateWith {
                (body[it.code] as? String)?.takeIf(String::isNotBlank) ?: error("text $name: no ${it.code} text")
            }
        return TextTemplate(name, use, params, bodies)
    }
}
