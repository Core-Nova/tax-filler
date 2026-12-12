package bg.taxfiller.notification.service

import bg.taxfiller.messaging.TransactionRunner
import bg.taxfiller.notification.event.ErasureEventRecorder
import bg.taxfiller.notification.repository.ErasureRepository
import org.slf4j.LoggerFactory
import java.time.Clock
import java.util.UUID

/**
 * Erases the message log of a deleted account (M14) and its notification preferences, device tokens and delivery
 * records (AX11), its e-mail preferences and the suppression rows that point at it (U11 to U13). None holds an address
 * or a body; all of it goes. Idempotent: a repeat deletes again but confirms only once.
 */
class UserErasureService(
    private val erasures: ErasureRepository,
    private val events: ErasureEventRecorder,
    private val tx: TransactionRunner,
    private val clock: Clock,
) {
    private val log = LoggerFactory.getLogger(UserErasureService::class.java)

    fun erase(userId: UUID) {
        tx.inTransaction {
            val now = clock.instant()
            val first = erasures.markErased(userId, now)
            val removed = erasures.deleteMessagesOf(userId) + erasures.deleteNotificationDataOf(userId)
            if (first) events.erasureCompleted(userId, now)
            log.info("user data erased user={} messages={} first={}", userId, removed, first)
        }
    }
}
