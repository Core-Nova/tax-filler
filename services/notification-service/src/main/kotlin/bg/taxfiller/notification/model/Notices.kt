package bg.taxfiller.notification.model

import java.time.Instant
import java.time.LocalDate
import java.time.LocalTime
import java.time.ZoneId
import java.time.ZonedDateTime
import java.util.UUID

/** The `notify.requested` command as the service sees it: ids and a key, never a name or a text. */
data class NoticeCommand(
    val eventId: UUID,
    val firmId: UUID,
    val eventKey: String,
    val recipientIds: List<String>,
    val refs: Map<String, String>,
)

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
) {
    /** A locked key keeps its defaults; otherwise the account's own setting, else the catalogue default. */
    fun enabled(
        entry: CatalogueEntry,
        channel: Channel,
    ): Boolean {
        val default = entry.defaults[channel] ?: return false
        if (entry.locked) return default
        return settings.firstOrNull { it.eventKey == entry.key && it.channel == channel }?.enabled ?: default
    }

    companion object {
        fun defaults(accountId: UUID): AccountPreferences = AccountPreferences(accountId, TemplateLocale.BG, null, emptyList())
    }
}

/** A change to preferences; null fields stay as they are. [quietHours] is applied only when [changeQuietHours]. */
data class PreferenceChange(
    val locale: TemplateLocale?,
    val changeQuietHours: Boolean,
    val quietHours: QuietHours?,
    val settings: List<ChannelSetting>,
)

/** Lifecycle of one delivery. `sent`, `failed` and `skipped` are final. */
enum class DeliveryStatus(
    val code: String,
) {
    SCHEDULED("scheduled"),
    SENDING("sending"),
    RETRYING("retrying"),
    SENT("sent"),
    FAILED("failed"),
    SKIPPED("skipped"),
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

    /** The provider failed; the delivery is retried with backoff. */
    data class Failed(
        val code: String,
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
