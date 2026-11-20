package bg.taxfiller.filing.service

import bg.taxfiller.filing.event.ErasureEventRecorder
import bg.taxfiller.filing.repository.ErasureRepository
import org.slf4j.LoggerFactory
import org.springframework.stereotype.Service
import org.springframework.transaction.annotation.Transactional
import java.time.Clock
import java.util.UUID

/**
 * Erases everything filing-service holds of a deleted account (I16): its cases with answers, proposals, items,
 * details and computations. Idempotent: a repeat deletes again (anything written since) but confirms only once.
 * Outbox rows of those cases stay until the relay's retention removes them: they hold ids, statuses and counts only.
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
        val cases = erasures.deleteCasesOf(userId)
        if (first) events.erasureCompleted(userId, now)
        log.info("user data erased user={} cases={} first={}", userId, cases, first)
    }
}
