package bg.taxfiller.submission.service

import bg.taxfiller.submission.event.ErasureEventRecorder
import bg.taxfiller.submission.repository.ErasureRepository
import org.slf4j.LoggerFactory
import org.springframework.stereotype.Service
import org.springframework.transaction.annotation.Transactional
import java.time.Clock
import java.util.UUID

/**
 * Erases the preparations of a deleted account (M14). Idempotent: a repeat deletes again (anything prepared
 * since) but confirms only once. A preparation another person made for this taxpayer goes too (it is the
 * taxpayer's return); one this user made for a client stays, as it is the client's.
 */
@Service
class UserErasureService(
    private val erasures: ErasureRepository,
    private val events: ErasureEventRecorder,
    private val clock: Clock,
) {
    private val log = LoggerFactory.getLogger(UserErasureService::class.java)

    @Transactional
    fun erase(userId: UUID) {
        val now = clock.instant()
        val first = erasures.markErased(userId, now)
        val removed = erasures.deletePreparationsOf(userId)
        if (first) events.erasureCompleted(userId, now)
        log.info("user data erased user={} preparations={} first={}", userId, removed, first)
    }
}
