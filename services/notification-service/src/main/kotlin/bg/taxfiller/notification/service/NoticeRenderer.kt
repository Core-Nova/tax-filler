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
        val needed = entry.linkRefs()
        val path =
            if (needed.all { refs[it] != null }) {
                CatalogueEntry.LINK_REF.replace(entry.link) { refs.getValue(it.groupValues[1]) }
            } else {
                catalogue.home.getValue(entry.audience)
            }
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
}

/** Turns an app path into the link a channel carries: the web app for e-mail, SMS and Viber, the app scheme for push. */
class LinkBuilder(
    private val webBase: String,
    private val appScheme: String,
) {
    fun web(path: String): String = webBase.trimEnd('/') + path

    fun deepLink(path: String): String = appScheme + path.trimStart('/')
}
