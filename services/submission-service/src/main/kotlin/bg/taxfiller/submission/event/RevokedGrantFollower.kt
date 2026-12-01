package bg.taxfiller.submission.event

import bg.taxfiller.messaging.RevokedGrantFeed
import org.springframework.context.SmartLifecycle

/**
 * Follows `identity.grant.revoked.v1` for the decision function (PV11): the feed fills the revoked-grant cache that
 * `PermissionGuard` reads, so an accountant whose grant was revoked cannot prepare (`grant_expired`) before the
 * delegated token runs out. Off when `taxfiller.submission.consumer-enabled` is false (tests fill the cache themselves).
 */
class RevokedGrantFollower(
    private val enabled: Boolean,
    private val feed: RevokedGrantFeed,
) : SmartLifecycle {
    override fun start() {
        if (enabled) feed.start()
    }

    override fun stop() = feed.close()

    override fun isRunning(): Boolean = feed.running
}
