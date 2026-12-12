package bg.taxfiller.notification.service

import bg.taxfiller.notification.mapper.NoticeMapper
import bg.taxfiller.notification.model.Delivery
import bg.taxfiller.notification.model.Notice
import java.util.UUID

/** One inbox item: the in-app delivery and its text in the account's language today. */
data class InboxItem(
    val delivery: Delivery,
    val notice: Notice,
)

/**
 * The caller's in-app notices, newest first, with text from the catalogue; and marking one read. The list always
 * shows every notice the grid allowed: a mute or "urgent only" (AF20) stops push, SMS, Viber and e-mail, never this list.
 */
class InboxService(
    private val context: NoticeContext,
    private val renderer: NoticeRenderer,
    private val mapper: NoticeMapper,
) {
    fun list(
        accountId: UUID,
        limit: Int,
    ): List<InboxItem> {
        val catalogue = context.catalogue.catalogue()
        val locale = context.preferences.of(accountId).locale
        return context.deliveries.inbox(accountId, limit).map(mapper::toModel).mapNotNull { delivery ->
            catalogue.find(delivery.eventKey)?.let { InboxItem(delivery, renderer.render(catalogue, it, locale, delivery.refs)) }
        }
    }

    /** False when [id] is not an in-app notice of the caller. */
    fun markRead(
        accountId: UUID,
        id: UUID,
    ): Boolean = context.deliveries.markRead(id, accountId, context.clock.instant())
}
