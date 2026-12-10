package bg.taxfiller.insights.service

import bg.taxfiller.insights.model.StreamReplay
import bg.taxfiller.insights.model.Subscription
import org.slf4j.LoggerFactory

/**
 * Rebuilds the read models from the event streams: every subscribed subject is read again from the start of its
 * stream through the same handlers the live consumers use. The handlers keep each row's newest view, so a rebuild
 * over a live database is safe and can run at any time; what the streams no longer hold (they keep 30 days) stays
 * as it was. Answers how many events it read per subject.
 */
class RebuildService(
    private val replay: StreamReplay,
    private val subscriptions: List<Subscription>,
) {
    private val log = LoggerFactory.getLogger(RebuildService::class.java)

    fun rebuild(): Map<String, Int> {
        val read = subscriptions.associate { it.subject to replay.replay(it) }
        log.info("insights rebuild read {} events from {} subjects", read.values.sum(), read.size)
        return read
    }
}
