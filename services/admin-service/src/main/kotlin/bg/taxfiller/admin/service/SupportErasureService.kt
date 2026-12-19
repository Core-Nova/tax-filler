package bg.taxfiller.admin.service

import bg.taxfiller.admin.event.ErasureEventRecorder
import bg.taxfiller.admin.repository.ErasedUsers
import bg.taxfiller.admin.repository.SupportRequestEraser
import org.slf4j.LoggerFactory
import org.springframework.transaction.annotation.Transactional
import java.time.Clock
import java.util.UUID

/**
 * Erases the support requests and replies of a deleted account (M14, `user.deleted`). Idempotent: a redelivered event
 * finds nothing left and does not confirm again; the first one writes `user.erasure_completed` to the outbox in the
 * same transaction. Logs the number of requests only, never the user id or any text.
 */
@Transactional
class SupportErasureService(
    private val eraser: SupportRequestEraser,
    private val erased: ErasedUsers,
    private val events: ErasureEventRecorder,
    private val clock: Clock,
) {
    private val log = LoggerFactory.getLogger(SupportErasureService::class.java)

    fun erase(userId: UUID): Int {
        val now = clock.instant()
        val first = erased.markErased(userId, now)
        val removed = eraser.deleteByOwner(userId.toString())
        if (first) events.erasureCompleted(userId, now)
        if (removed > 0) log.info("erased {} support requests of a deleted account", removed)
        return removed
    }
}
