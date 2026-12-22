package bg.taxfiller.notification.service

import bg.taxfiller.notification.mapper.NoticeMapper
import bg.taxfiller.notification.model.Channel
import bg.taxfiller.notification.model.DeliveryStatus
import bg.taxfiller.notification.model.SentChannel
import bg.taxfiller.notification.model.SentNotice
import bg.taxfiller.notification.model.TemplateLocale
import bg.taxfiller.notification.repository.SentDelivery
import java.time.Instant
import java.util.UUID

/**
 * What was sent to the caller (AF61, the portal's Notifications page): the delivery rows of a command grouped into one
 * notice with its channels, newest first. Rows hold no text and no address, so neither does the answer; the app path is
 * built from the catalogue and the command's ids. A key the catalogue no longer has is left out.
 */
class SentService(
    private val context: NoticeContext,
    private val renderer: NoticeRenderer,
    private val mapper: NoticeMapper,
) {
    /** Up to [limit] notices first made before [before] (all when null), newest first. */
    fun list(
        accountId: UUID,
        limit: Int,
        before: Instant?,
    ): List<SentNotice> {
        val catalogue = context.catalogue.catalogue()
        return context.deliveries
            .sentGroups(accountId, before, limit)
            .groupBy { it.eventId }
            .values
            .mapNotNull { rows ->
                catalogue.find(rows.first().eventKey)?.let { entry ->
                    notice(rows, renderer.render(catalogue, entry, LOCALE, refs(rows)).path)
                }
            }
    }

    private fun refs(rows: List<SentDelivery>): Map<String, String> = mapper.refsOf(rows.first().refs)

    private fun notice(
        rows: List<SentDelivery>,
        path: String,
    ): SentNotice {
        val first = rows.first()
        val inApp = rows.firstOrNull { it.channel == Channel.IN_APP.code }
        return SentNotice(
            eventId = first.eventId,
            eventKey = first.eventKey,
            at = rows.minOf { it.createdAt },
            readAt = inApp?.readAt,
            inboxItemId = inApp?.id,
            path = path,
            channels = rows.mapNotNull(::channel),
        )
    }

    private fun channel(row: SentDelivery): SentChannel? =
        Channel.fromCode(row.channel)?.let { SentChannel(it, DeliveryStatus.fromCode(row.status), row.updatedAt) }

    private companion object {
        /** The path does not depend on the language. */
        val LOCALE = TemplateLocale.BG
    }
}
