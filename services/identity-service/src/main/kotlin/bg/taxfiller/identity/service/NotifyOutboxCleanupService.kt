package bg.taxfiller.identity.service

import bg.taxfiller.identity.repository.NotifyOutboxRepository
import org.slf4j.LoggerFactory
import java.time.Clock
import java.time.Duration

/**
 * Link retention of the e-mail commands (OP21). An outbox row of a `notify.*` command holds the address and a plain link or
 * code, needed only until the relay has published it. This blanks the payload of such rows once they have been published
 * for [keep]; the row stays (id and timestamps, for de-duplication and the outbox metrics) until the relay's own purge after
 * the outbox retention. Unpublished rows and the event rows of other subjects are never touched. Logs the count only.
 */
class NotifyOutboxCleanupService(
    private val rows: NotifyOutboxRepository,
    private val clock: Clock,
    private val keep: Duration,
) {
    private val log = LoggerFactory.getLogger(NotifyOutboxCleanupService::class.java)

    /** One pass; returns how many payloads were blanked. */
    fun run(): Int {
        val blanked = rows.blankPublished(SUBJECT_PREFIX, clock.instant().minus(keep))
        if (blanked > 0) log.info("notify outbox payloads cleared count={}", blanked)
        return blanked
    }

    companion object {
        const val SUBJECT_PREFIX = "notify."
    }
}
