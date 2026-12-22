package bg.taxfiller.filing.service

import bg.taxfiller.filing.event.ErasureEventRecorder
import bg.taxfiller.filing.repository.ErasureRepository
import bg.taxfiller.filing.repository.PortalContactRepository
import org.slf4j.LoggerFactory
import org.springframework.stereotype.Service
import org.springframework.transaction.annotation.Transactional
import java.time.Clock
import java.util.UUID

/**
 * Erases everything filing-service holds of a deleted account (I16): its cases with answers, proposals, items,
 * details and computations, and its copy of the account's portal access (AF57). Idempotent: a repeat deletes again
 * (anything written since) but confirms only once.
 * Outbox rows of those cases stay until the relay's retention removes them: they hold ids, statuses and counts only.
 * AC09: the taxpayer's data key is shredded in the same transaction, so a copy of the sealed values (a replica, a
 * backup) cannot be opened with this database's keys any more.
 */
@Service
class UserErasureService(
    private val erasures: ErasureRepository,
    private val events: ErasureEventRecorder,
    private val keys: TaxpayerKeyService,
    private val clock: Clock,
    private val contacts: PortalContactRepository,
) {
    private val log = LoggerFactory.getLogger(UserErasureService::class.java)

    @Transactional
    fun erase(userId: UUID) {
        val now = clock.instant()
        val first = erasures.markErased(userId, now)
        val cases = erasures.deleteCasesOf(userId)
        keys.shred(userId, SHRED_REASON)
        contacts.forgetAccount(userId)
        if (first) events.erasureCompleted(userId, now)
        log.info("user data erased user={} cases={} first={}", userId, cases, first)
    }

    private companion object {
        /** The reason code of the shred in the `audit.crypto` line. */
        const val SHRED_REASON = "user_deleted"
    }
}
