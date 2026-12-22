package bg.taxfiller.notification.service

import bg.taxfiller.notification.model.Catalogue
import bg.taxfiller.notification.model.CatalogueEntry
import bg.taxfiller.notification.model.Notice
import bg.taxfiller.notification.model.TemplateLocale

/**
 * The text of a notice from the catalogue in the recipient's language, and its app path with the command's refs
 * filled in. A ref the link needs but the command lacks sends the person to their audience's home instead.
 */
class NoticeRenderer {
    fun render(
        catalogue: Catalogue,
        entry: CatalogueEntry,
        locale: TemplateLocale,
        refs: Map<String, String>,
    ): Notice {
        val text = entry.texts.getValue(locale)
        val path =
            entry
                .linkOptions()
                .firstOrNull { option -> refsOf(option).all { refs[it] != null } }
                ?.let { option -> CatalogueEntry.LINK_REF.replace(option) { refs.getValue(it.groupValues[1]) } }
                ?: catalogue.home.getValue(entry.audience)
        return Notice(
            eventKey = entry.key,
            title = text.title,
            body = text.body,
            path = path,
            locale = locale,
            button = catalogue.button.getValue(locale),
            updateAudience = entry.updateAudience,
        )
    }

    private fun refsOf(option: String): List<String> =
        CatalogueEntry.LINK_REF
            .findAll(option)
            .map { it.groupValues[1] }
            .toList()
}

/** Turns an app path into the link a channel carries: the web app for e-mail, SMS and Viber, the app scheme for push. */
class LinkBuilder(
    private val webBase: String,
    private val appScheme: String,
) {
    fun web(path: String): String = webBase.trimEnd('/') + path

    fun deepLink(path: String): String = appScheme + path.trimStart('/')
}
