package bg.taxfiller.notification.mapper

import bg.taxfiller.notification.model.EmailCategory
import bg.taxfiller.notification.model.ParamKind
import bg.taxfiller.notification.model.ParamSpec
import bg.taxfiller.notification.model.TemplateLocale
import org.yaml.snakeyaml.LoaderOptions
import org.yaml.snakeyaml.Yaml
import org.yaml.snakeyaml.constructor.SafeConstructor

/** Turns `subject.yaml` and `params.yaml` text into model values; fails loudly on anything unexpected. */
class TemplateYamlMapper {
    fun subjects(
        template: String,
        text: String,
    ): Map<TemplateLocale, String> {
        val map = parse(template, "subject.yaml", text)
        return TemplateLocale.entries.associateWith {
            requireNotNull(map[it.code]?.toString()?.trim()?.takeIf(String::isNotEmpty)) {
                "$template/subject.yaml has no subject for ${it.code}"
            }
        }
    }

    /** The `category:` of `params.yaml`; every template names one, so a new mail cannot be unsubscribable or not by accident. */
    fun category(
        template: String,
        text: String,
    ): EmailCategory {
        val code = parse(template, "params.yaml", text)["category"]?.toString() ?: error("$template/params.yaml needs a category:")
        return EmailCategory.fromCode(code) ?: error("$template/params.yaml: unknown category $code")
    }

    fun params(
        template: String,
        text: String,
    ): Map<String, ParamSpec> {
        val declared = parse(template, "params.yaml", text)["params"] as? Map<*, *> ?: error("$template/params.yaml needs a params: map")
        return declared.entries.associate { (name, body) -> name.toString() to spec(template, name.toString(), body) }
    }

    private fun spec(
        template: String,
        name: String,
        body: Any?,
    ): ParamSpec {
        val fields = body as? Map<*, *> ?: error("$template/params.yaml: $name must be a map with kind and sample")
        val kind = ParamKind.fromCode(fields["kind"].toString()) ?: error("$template/params.yaml: $name has an unknown kind")
        val sample = fields["sample"]?.toString() ?: error("$template/params.yaml: $name has no sample")
        val optional =
            when (val value = fields["optional"]) {
                null -> false
                is Boolean -> value
                else -> error("$template/params.yaml: $name has an optional: that is not true or false")
            }
        val group = fields["group"]?.toString()
        if (group != null && !optional) error("$template/params.yaml: $name has a group: but is not optional")
        return ParamSpec(name, kind, sample, optional, group)
    }

    private fun parse(
        template: String,
        file: String,
        text: String,
    ): Map<*, *> = Yaml(SafeConstructor(LoaderOptions())).load<Any?>(text) as? Map<*, *> ?: error("$template/$file must be a map")
}
