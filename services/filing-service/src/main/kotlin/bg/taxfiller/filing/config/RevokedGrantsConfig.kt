package bg.taxfiller.filing.config

import bg.taxfiller.filing.FilingProperties
import bg.taxfiller.filing.event.RevokedGrantFollower
import bg.taxfiller.messaging.RevokedGrantCache
import bg.taxfiller.messaging.RevokedGrantFeed
import org.springframework.context.annotation.Bean
import org.springframework.context.annotation.Configuration
import java.time.Clock

/**
 * The revoked-grant cache (PV11): libs/web's `PermissionGuard` reads it as the service's `RevokedGrants`, and the
 * follower fills it from the GRANTS stream (an ordered consumer per instance, replaying the last 10 minutes on start).
 */
@Configuration
class RevokedGrantsConfig {
    @Bean
    fun revokedGrantCache(clock: Clock): RevokedGrantCache = RevokedGrantCache(clock)

    @Bean
    fun revokedGrantFollower(
        props: FilingProperties,
        cache: RevokedGrantCache,
        clock: Clock,
    ): RevokedGrantFollower =
        RevokedGrantFollower(props.consumerEnabled, RevokedGrantFeed(props.natsUrl, "filing-service-revoked-grants", cache, clock))
}
