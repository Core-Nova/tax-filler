package bg.taxfiller.notification.model

import java.time.Instant
import java.time.LocalDate
import java.util.UUID

/** One key and channel of the grid, with no value. */
data class ChannelKey(
    val eventKey: String,
    val channel: Channel,
)

/** Where the value of a grid cell comes from: the account's own choice, the firm's default or the catalogue. */
enum class SettingSource(
    val code: String,
) {
    OWN("own"),
    FIRM("firm"),
    CATALOGUE("catalogue"),
}

/** What a mute is about: a client (the `clientId` ref of a command) or a conversation thread (`threadId`). */
enum class MuteKind(
    val code: String,
    val ref: String,
) {
    CLIENT("client", "clientId"),
    THREAD("thread", "threadId"),
    ;

    companion object {
        fun fromCode(code: String): MuteKind? = entries.firstOrNull { it.code == code }
    }
}

/** A client or thread one account muted in one firm, until [until] (null: until it is switched off). */
data class Mute(
    val kind: MuteKind,
    val sourceId: UUID,
    val until: Instant?,
) {
    fun activeAt(now: Instant): Boolean = until == null || until > now

    /** True when [refs] (the command's ids) point at the muted client or thread. */
    fun matches(refs: Map<String, String>): Boolean = refs[kind.ref]?.let { it.equals(sourceId.toString(), ignoreCase = true) } == true
}

/**
 * What one account chose in one firm (AF20): mutes, "urgent only", and the firm's own defaults for the grid. All three
 * are read for the firm of the command or delivery, so nothing set in one firm reaches another.
 */
data class FirmScope(
    val firmId: UUID?,
    val mutes: List<Mute> = emptyList(),
    val urgentOnly: Boolean = false,
    val firmDefaults: List<ChannelSetting> = emptyList(),
) {
    fun mutedBy(
        refs: Map<String, String>,
        now: Instant,
    ): Boolean = mutes.any { it.activeAt(now) && it.matches(refs) }

    companion object {
        /** No firm, nothing muted, no defaults of a firm. */
        val NONE = FirmScope(null)
    }
}

/** The daily digest of an account: the hour (0 to 23, Europe/Sofia) and the Sofia date of the last one claimed. */
data class DigestSetting(
    val hour: Int,
    val lastDay: LocalDate?,
)

/** A change of the digest choice: off, or on at [hour]. */
data class DigestChange(
    val enabled: Boolean,
    val hour: Int?,
)

/** One channel of one notice and the ids the command carried (the refs a mute is matched against). */
data class ChannelRequest(
    val entry: CatalogueEntry,
    val channel: Channel,
    val refs: Map<String, String>,
)

/** The verdict on one channel of one notice for one account: send it (maybe held for a digest) or leave it out with a code. */
sealed interface ChannelVerdict {
    data object Allow : ChannelVerdict

    data class Block(
        val code: String,
    ) : ChannelVerdict
}

/** A change of the firm's defaults: one cell switched on or off, or (enabled null) back to the catalogue default. */
data class FirmDefaultChange(
    val key: ChannelKey,
    val enabled: Boolean?,
)

/**
 * An account's preferences next to the catalogue keys they apply to, the defaults of the firm the caller works in
 * ([firmDefaults], empty without a firm) and whether the daily digest can be chosen ([digestAvailable]).
 */
data class PreferencesView(
    val preferences: AccountPreferences,
    val entries: List<CatalogueEntry>,
    val firmDefaults: List<ChannelSetting> = emptyList(),
    val digestAvailable: Boolean = false,
    /** How the last delivery on each channel ended for this account (AF22); a channel never used is absent. */
    val lastDeliveries: List<ChannelDelivery> = emptyList(),
)

/** How the newest delivery of an account on one [channel] stands: its [status] and the time it last changed. Codes only. */
data class ChannelDelivery(
    val channel: Channel,
    val status: DeliveryStatus,
    val failure: String?,
    val at: Instant,
)

/** An account's mutes and "urgent only" in one firm. */
data class Controls(
    val firmId: UUID,
    val urgentOnly: Boolean,
    val mutes: List<Mute>,
)

/** The firm's defaults for the channel grid next to the catalogue keys they apply to. */
data class FirmDefaultsView(
    val entries: List<CatalogueEntry>,
    val defaults: List<ChannelSetting>,
)
