package bg.taxfiller.notification.service

import bg.taxfiller.notification.model.AccountPreferences
import bg.taxfiller.notification.model.CatalogueEntry
import bg.taxfiller.notification.model.Channel
import bg.taxfiller.notification.model.ChannelRequest
import bg.taxfiller.notification.model.ChannelVerdict
import bg.taxfiller.notification.model.FirmScope
import java.time.Instant

/**
 * Decides whether one channel of one notice goes to one account, from the account's grid, the firm's defaults, its
 * mutes and "urgent only" in the firm the notice comes from (AF20). Pure: the same answer at planning time and again
 * when a held delivery is sent. The in-app record is made whatever is muted, and "urgent only" never
 * takes it out of the list: both stop push, SMS, Viber and e-mail only.
 *
 * Order: grid (own choice, firm default, catalogue default), then for push, SMS, Viber and e-mail "urgent only", then a
 * mute of the client or thread. Urgent and security notices pass both; a mention passes a mute.
 */
class DeliveryPolicy {
    fun verdict(
        request: ChannelRequest,
        preferences: AccountPreferences,
        scope: FirmScope,
        now: Instant,
    ): ChannelVerdict {
        val (entry, channel, refs) = request
        return when {
            !preferences.enabled(entry, channel, scope.firmDefaults) -> ChannelVerdict.Block(PREFERENCE_OFF)
            channel == Channel.IN_APP -> ChannelVerdict.Allow
            scope.urgentOnly && !entry.isUrgent -> ChannelVerdict.Block(URGENT_ONLY)
            !entry.breaksMute && scope.mutedBy(refs, now) -> ChannelVerdict.Block(MUTED)
            else -> ChannelVerdict.Allow
        }
    }

    /** A non-urgent e-mail of an account with a daily digest waits for it instead of going out on its own. */
    fun holdsForDigest(
        entry: CatalogueEntry,
        channel: Channel,
        preferences: AccountPreferences,
    ): Boolean = channel == Channel.EMAIL && !entry.isUrgent && preferences.digest != null

    companion object {
        const val PREFERENCE_OFF = "preference_off"
        const val URGENT_ONLY = "urgent_only"
        const val MUTED = "muted"
    }
}
