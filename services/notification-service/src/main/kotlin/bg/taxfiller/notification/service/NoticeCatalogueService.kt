package bg.taxfiller.notification.service

import bg.taxfiller.notification.model.Audience
import bg.taxfiller.notification.model.CatalogueEntry
import bg.taxfiller.notification.model.CatalogueListing
import bg.taxfiller.notification.model.Channel
import bg.taxfiller.notification.model.TemplateLocale
import bg.taxfiller.notification.model.TextTemplates
import bg.taxfiller.notification.model.TextUse
import bg.taxfiller.notification.repository.CatalogueRepository

/**
 * The catalogue as the portal's Notifications page shows it (AF61): the keys of one audience with their text in one
 * language and the text an SMS or Viber would carry. Only the portal audiences are listed (`contact`, `account`): a
 * member's keys, the compliance keys among them, are never returned to a client or a person.
 */
class NoticeCatalogueService(
    private val catalogue: CatalogueRepository,
    private val renderer: NoticeRenderer,
    private val texts: TextTemplates,
    private val links: LinkBuilder,
) {
    fun list(
        audience: Audience,
        locale: TemplateLocale,
    ): List<CatalogueListing> {
        require(audience in PORTAL_AUDIENCES) { "the audience $audience is not offered to the portal" }
        val all = catalogue.catalogue()
        return all.entries.values
            .filter { it.audience == audience }
            .map { entry ->
                CatalogueListing(
                    entry,
                    entry.label.getValue(locale),
                    entry.texts.getValue(locale),
                    smsText(entry, locale, renderer.render(all, entry, locale, emptyMap()).path),
                )
            }
    }

    /** The one short line with a link (to the audience's home, as no record is known here); null for a key that never uses a text channel. */
    private fun smsText(
        entry: CatalogueEntry,
        locale: TemplateLocale,
        path: String,
    ): String? =
        if (entry.allows(Channel.SMS) || entry.allows(Channel.VIBER)) {
            texts.render(TextTemplates.NOTICE, TextUse.NOTICE, locale, mapOf("link" to links.web(path)))
        } else {
            null
        }

    companion object {
        val PORTAL_AUDIENCES = setOf(Audience.CONTACT, Audience.ACCOUNT)
    }
}
