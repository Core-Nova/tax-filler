package bg.taxfiller.notification.mapper

import bg.taxfiller.notification.model.Audience
import bg.taxfiller.notification.model.Catalogue
import bg.taxfiller.notification.model.CatalogueEntry
import bg.taxfiller.notification.model.Channel
import bg.taxfiller.notification.model.NoticeText
import bg.taxfiller.notification.model.TemplateLocale
import bg.taxfiller.notification.model.UpdateAudience
import org.yaml.snakeyaml.LoaderOptions
import org.yaml.snakeyaml.Yaml
import org.yaml.snakeyaml.constructor.SafeConstructor

/** Turns `catalogue/notifications.yaml` into the [Catalogue]; fails loudly on anything unexpected, so a bad file stops startup. */
class CatalogueYamlMapper {
    fun catalogue(text: String): Catalogue {
        val root = Yaml(SafeConstructor(LoaderOptions())).load<Any?>(text) as? Map<*, *> ?: error("catalogue must be a map")
        val home = map(root["home"], "home")
        val notices = map(root["notices"], "notices")
        return Catalogue(
            entries = notices.entries.associate { (key, body) -> key.toString() to entry(key.toString(), map(body, key.toString())) },
            home = Audience.entries.associateWith { requireText(home[it.code], "home.${it.code}") },
            button = perLocale(map(root["button"], "button"), "button"),
        )
    }

    private fun entry(
        key: String,
        body: Map<*, *>,
    ): CatalogueEntry {
        require(KEY.matches(key)) { "catalogue: key '$key' is not a valid event key" }
        val audience = Audience.fromCode(body["audience"].toString()) ?: error("catalogue $key: unknown audience")
        val channels = map(body["channels"], "$key.channels")
        val defaults =
            channels.entries.associate { (name, on) ->
                val channel = Channel.fromCode(name.toString()) ?: error("catalogue $key: unknown channel '$name'")
                channel to (on as? Boolean ?: error("catalogue $key: channel '$name' needs true or false"))
            }
        require(defaults.isNotEmpty()) { "catalogue $key: no channel" }
        val texts =
            TemplateLocale.entries.associateWith {
                val text = map(body[it.code], "$key.${it.code}")
                NoticeText(requireText(text["title"], "$key.${it.code}.title"), requireText(text["body"], "$key.${it.code}.body"))
            }
        val link = requireText(body["link"], "$key.link")
        require(link.startsWith("/")) { "catalogue $key: link must be an app path" }
        val always = body["always"] == true
        require(!always || body["locked"] == true) { "catalogue $key: always goes only with locked" }
        return CatalogueEntry(
            key,
            audience,
            perLocale(map(body["label"], "$key.label"), "$key.label"),
            defaults,
            body["locked"] == true,
            link,
            texts,
            urgent = body["urgent"] == true,
            mention = body["mention"] == true,
            restricted = body["restricted"] == true,
            always = always,
            updateAudience = updateAudience(key, body["updates"]),
        )
    }

    private fun updateAudience(
        key: String,
        value: Any?,
    ): UpdateAudience? = value?.let { UpdateAudience.fromCode(it.toString()) ?: error("catalogue $key: updates must be team or clients") }

    private fun perLocale(
        values: Map<*, *>,
        where: String,
    ): Map<TemplateLocale, String> = TemplateLocale.entries.associateWith { requireText(values[it.code], "$where.${it.code}") }

    private fun map(
        value: Any?,
        where: String,
    ): Map<*, *> = value as? Map<*, *> ?: error("catalogue: $where must be a map")

    private fun requireText(
        value: Any?,
        where: String,
    ): String = value?.toString()?.trim()?.takeIf(String::isNotEmpty) ?: error("catalogue: $where is missing")

    private companion object {
        val KEY = Regex("^[a-z][a-z0-9_.]{0,79}$")
    }
}
