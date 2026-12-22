package bg.taxfiller.notification.model

import java.time.Instant
import java.time.LocalDate
import java.time.LocalTime
import java.time.ZoneId
import java.time.ZonedDateTime
import java.util.UUID

/**
 * The `notify.requested` command as the service sees it: ids and a key, never a name or a text. [recipientAudience] is
 * the audience code the publisher declares for every recipient (`member` or `contact`, V27); null when it sent none.
 */
data class NoticeCommand(
    val eventId: UUID,
    val firmId: UUID,
    val eventKey: String,
    val recipientIds: List<String>,
    val refs: Map<String, String>,
    val recipientAudience: String? = null,
) {
    /** True for a command of an account event (O05): it has no firm, [NO_FIRM] stands in. */
    val isAccountEvent: Boolean get() = firmId == NO_FIRM

    companion object {
        /** The "firm" of a notice to a person's own account: the nil id. No firm has it, so no firm scope is ever read for it. */
        val NO_FIRM: UUID = UUID(0L, 0L)
    }
}

/** Quiet hours in [ZONE]; [start] after [end] spans midnight (22:00 to 07:00). */
data class QuietHours(
    val start: LocalTime,
    val end: LocalTime,
) {
    fun contains(time: LocalTime): Boolean =
        when {
            start == end -> false
            start < end -> time >= start && time < end
            else -> time >= start || time < end
        }

    /** [at] itself when it is outside quiet hours, else the moment they end. */
    fun nextAllowed(at: Instant): Instant {
        val local = at.atZone(ZONE)
        if (!contains(local.toLocalTime())) return at
        val endDay: LocalDate = if (start > end && local.toLocalTime() >= start) local.toLocalDate().plusDays(1) else local.toLocalDate()
        return ZonedDateTime.of(endDay, end, ZONE).toInstant()
    }

    companion object {
        /** Quiet hours are kept in Sofia time, where the firms and their clients are. */
        val ZONE: ZoneId = ZoneId.of("Europe/Sofia")
    }
}

/** One switched channel of one key. */
data class ChannelSetting(
    val eventKey: String,
    val channel: Channel,
    val enabled: Boolean,
)

/** What an account chose: language, quiet hours and the channels it switched away from the default. */
data class AccountPreferences(
    val accountId: UUID,
    val locale: TemplateLocale,
    val quietHours: QuietHours?,
    val settings: List<ChannelSetting>,
    /** The daily e-mail digest the account chose (AF20), null when it did not. */
    val digest: DigestSetting? = null,
) {
    /**
     * A locked key keeps its catalogue default. Otherwise: the account's own setting, else the default of the firm
     * ([firmDefaults], AF20), else the catalogue default.
     */
    fun enabled(
        entry: CatalogueEntry,
        channel: Channel,
        firmDefaults: List<ChannelSetting> = emptyList(),
    ): Boolean {
        val catalogue = entry.defaults[channel] ?: return false
        if (entry.locked) return catalogue
        return own(entry, channel) ?: firmDefault(entry, channel, firmDefaults) ?: catalogue
    }

    /** What the grid would show without the account's own choice: the firm's default, else the catalogue's. */
    fun defaultFor(
        entry: CatalogueEntry,
        channel: Channel,
        firmDefaults: List<ChannelSetting>,
    ): Boolean {
        val catalogue = entry.defaults[channel] ?: return false
        return if (entry.locked) catalogue else firmDefault(entry, channel, firmDefaults) ?: catalogue
    }

    /** Where the value of [enabled] comes from. */
    fun sourceOf(
        entry: CatalogueEntry,
        channel: Channel,
        firmDefaults: List<ChannelSetting>,
    ): SettingSource =
        when {
            entry.locked -> SettingSource.CATALOGUE
            own(entry, channel) != null -> SettingSource.OWN
            firmDefault(entry, channel, firmDefaults) != null -> SettingSource.FIRM
            else -> SettingSource.CATALOGUE
        }

    private fun own(
        entry: CatalogueEntry,
        channel: Channel,
    ): Boolean? = settings.firstOrNull { it.eventKey == entry.key && it.channel == channel }?.enabled

    private fun firmDefault(
        entry: CatalogueEntry,
        channel: Channel,
        firmDefaults: List<ChannelSetting>,
    ): Boolean? = firmDefaults.firstOrNull { it.eventKey == entry.key && it.channel == channel }?.enabled

    companion object {
        fun defaults(accountId: UUID): AccountPreferences = AccountPreferences(accountId, TemplateLocale.BG, null, emptyList())
    }
}

/**
 * A change to preferences; null fields stay as they are. [quietHours] is applied only when [changeQuietHours].
 * [resets] drop the account's own choice of a channel, so it follows the firm's or the catalogue's default again;
 * [digest] switches the daily digest on or off.
 */
data class PreferenceChange(
    val locale: TemplateLocale?,
    val changeQuietHours: Boolean,
    val quietHours: QuietHours?,
    val settings: List<ChannelSetting>,
    val resets: List<ChannelKey> = emptyList(),
    val digest: DigestChange? = null,
)

/** Lifecycle of one delivery. `sent`, `failed`, `dead` and `skipped` are final. */
enum class DeliveryStatus(
    val code: String,
) {
    SCHEDULED("scheduled"),
    SENDING("sending"),
    RETRYING("retrying"),
    SENT("sent"),

    /** The provider refused for good (a permanent failure): not retried. */
    FAILED("failed"),

    /** The dead-letter state (AF22): every attempt failed with a retryable failure. Kept for the owner to look at, never sent again. */
    DEAD("dead"),
    SKIPPED("skipped"),

    /** An e-mail waiting for the account's daily digest (AF20). Not sent on its own. */
    HELD("held"),
    ;

    companion object {
        fun fromCode(code: String): DeliveryStatus = entries.first { it.code == code }
    }
}

/** One delivery to one account on one channel; holds ids and the outcome, never the text or the address. */
data class Delivery(
    val id: UUID,
    val eventId: UUID,
    val firmId: UUID,
    val accountId: UUID,
    val eventKey: String,
    val channel: Channel,
    val status: DeliveryStatus,
    val attempts: Int,
    val refs: Map<String, String>,
    val dueAt: Instant,
    val readAt: Instant?,
    val createdAt: Instant,
)

/** The text of a notice in the recipient's language and the app path it points at. */
data class Notice(
    val eventKey: String,
    val title: String,
    val body: String,
    val path: String,
    val locale: TemplateLocale,
    val button: String,
    /** The firm the notice belongs to (AF21: a text's cost is the firm's); null for a person's own notice. */
    val firmId: java.util.UUID? = null,
    /** AF45: the Updates tab the notice is listed under, from the catalogue; null for All only. */
    val updateAudience: UpdateAudience? = null,
)

/** What a channel adapter reports. Codes only: never the address, the token or the provider's error text. */
sealed interface DeliveryOutcome {
    data class Sent(
        val providerId: String?,
    ) : DeliveryOutcome

    /** Nothing to deliver to (no address, no device): final, not retried. */
    data class Skipped(
        val code: String,
    ) : DeliveryOutcome

    /**
     * The provider failed. A [retryable] failure (the default: provider down, 429, 5xx) is retried with backoff and ends
     * `dead` after the last attempt; a permanent one (the provider refused for good) ends `failed` at once.
     */
    data class Failed(
        val code: String,
        val retryable: Boolean = true,
    ) : DeliveryOutcome
}

/** A registered phone or browser for push. The token is kept sealed and only opened to send. */
data class DeviceToken(
    val id: UUID,
    val accountId: UUID,
    val platform: String,
    val registeredAt: Instant,
    val lastSeenAt: Instant,
)

/** Why a `notify.requested` command was not taken. Counted per code; never sent. */
enum class NoticeRefusal(
    val code: String,
) {
    UNKNOWN_KEY("unknown_key"),
    INVALID_REFS("invalid_refs"),
    INVALID_RECIPIENT("invalid_recipient"),
    FLAG_OFF("flag_off"),

    /** O05: a key for a person's own account sent with a firm, or a firm key sent without one. */
    WRONG_AUDIENCE("wrong_audience"),

    /** V27: the publisher declared recipients of another audience than the key's (`recipientAudience`). */
    AUDIENCE_MISMATCH("audience_mismatch"),

    /** V27: a restricted key sent without `recipientAudience` (refused while `notifications.audience_strict` is on). */
    AUDIENCE_UNDECLARED("audience_undeclared"),
}

/** A device token that is not an Expo push token, or a platform that is not known. Carries a code, never the token. */
class InvalidDeviceTokenException(
    val code: String,
) : RuntimeException(code)

/** A preference change the catalogue does not allow; [field] names the part of the request. */
class PreferenceRejectedException(
    val code: String,
    val field: String,
) : RuntimeException(code)

/** One notice of the "sent" list (AF61): a command's rows grouped, newest first. Codes, ids and times only. */
data class SentNotice(
    val eventId: UUID,
    val eventKey: String,
    val at: Instant,
    val readAt: Instant?,
    /** The id of the in-app copy in the inbox (what `POST /v1/notifications/inbox/{id}/read` takes); null with no in-app delivery. */
    val inboxItemId: UUID?,
    val path: String,
    val channels: List<SentChannel>,
)

/** How one channel of a [SentNotice] stands, and since when. */
data class SentChannel(
    val channel: Channel,
    val status: DeliveryStatus,
    val at: Instant,
)

/** One key of the catalogue as the portal page shows it, in one language. [smsText] only for a key that may use SMS or Viber. */
data class CatalogueListing(
    val entry: CatalogueEntry,
    val label: String,
    val text: NoticeText,
    val smsText: String?,
)
