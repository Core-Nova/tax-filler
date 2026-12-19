package bg.taxfiller.admin.service

import bg.taxfiller.admin.repository.SupportRequestEraser
import org.slf4j.LoggerFactory
import org.springframework.transaction.annotation.Transactional
import java.util.UUID

/**
 * Erases the support requests and replies of a deleted account (M14, `user.deleted`). Idempotent: a redelivered event
 * finds nothing left. Logs the number of requests only, never the user id or any text.
 */
@Transactional
class SupportErasureService(
    private val eraser: SupportRequestEraser,
) {
    private val log = LoggerFactory.getLogger(SupportErasureService::class.java)

    fun erase(userId: UUID): Int {
        val removed = eraser.deleteByOwner(userId.toString())
        if (removed > 0) log.info("erased {} support requests of a deleted account", removed)
        return removed
    }
}
