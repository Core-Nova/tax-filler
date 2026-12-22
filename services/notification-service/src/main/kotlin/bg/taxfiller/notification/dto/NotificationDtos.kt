package bg.taxfiller.notification.dto

import java.time.Instant

/** Quiet hours in Europe/Sofia, `HH:mm`; `enabled` false means none (start and end are then ignored). */
data class QuietHoursDto(
    val enabled: Boolean,
    val start: String? = null,
    val end: String? = null,
)

/**
 * One channel of one key: whether it is on for the caller, what it would be without the caller's own choice (the firm's
 * default, else the catalogue's) and where the value comes from: `own`, `firm` or `catalogue`.
 */
data class ChannelStateDto(
    val channel: String,
    val enabled: Boolean,
    val default: Boolean,
    val source: String,
)

/** The daily digest as the caller sees it: `available` when the feature is on, the hour (Europe/Sofia) when `enabled`. */
data class DigestDto(
    val available: Boolean,
    val enabled: Boolean,
    val hour: Int? = null,
)

/** A change of the daily digest: off, or on at `hour` (0 to 23, Europe/Sofia). */
data class DigestChangeDto(
    val enabled: Boolean,
    val hour: Int? = null,
)

/** One catalogue key as the settings screen shows it. */
data class NotificationSettingDto(
    val eventKey: String,
    val audience: String,
    val label: String,
    val locked: Boolean,
    val channels: List<ChannelStateDto>,
)

/** `GET /v1/notifications/preferences`. */
data class PreferencesDto(
    val locale: String,
    val timeZone: String,
    val quietHours: QuietHoursDto,
    val digest: DigestDto,
    val notifications: List<NotificationSettingDto>,
    val deliveries: List<ChannelDeliveryDto> = emptyList(),
)

/**
 * How the newest delivery on a channel ended for the caller (AF22): `sent`, `retrying`, `failed` (the provider refused for
 * good) or `dead` (every attempt failed). `failure` is a code, never a provider text, an address or a number.
 */
data class ChannelDeliveryDto(
    val channel: String,
    val status: String,
    val failure: String? = null,
    val at: Instant,
)

/** One switch in `PUT /v1/notifications/preferences`: `enabled`, or `reset` to follow the firm's or the catalogue's default again. */
data class SettingChangeDto(
    val eventKey: String,
    val channel: String,
    val enabled: Boolean? = null,
    val reset: Boolean = false,
)

/** `PUT /v1/notifications/preferences`: what is left out stays as it is. */
data class PreferencesUpdateDto(
    val locale: String? = null,
    val quietHours: QuietHoursDto? = null,
    val digest: DigestChangeDto? = null,
    val settings: List<SettingChangeDto> = emptyList(),
)

/** `POST /v1/notifications/devices`: the Expo push token of this app install and its platform. */
data class DeviceRegistrationDto(
    val token: String,
    val platform: String,
)

/** A registered device. The token is never returned. */
data class DeviceDto(
    val id: String,
    val platform: String,
    val registeredAt: Instant,
    val lastSeenAt: Instant,
)

data class DeviceListDto(
    val devices: List<DeviceDto>,
)

/** An in-app notice: fixed text from the catalogue and the app path to open. */
data class InboxItemDto(
    val id: String,
    val eventKey: String,
    val title: String,
    val body: String,
    val path: String,
    val createdAt: Instant,
    val readAt: Instant?,
    /** AF45: `team` or `clients` (the Updates tab besides All), or [ALL_ONLY] (`all`) for a notice listed under All only. */
    val audience: String = ALL_ONLY,
) {
    companion object {
        const val ALL_ONLY = "all"
    }
}

data class InboxDto(
    val items: List<InboxItemDto>,
)

/** A client or thread the caller muted in the active firm; `until` null means until it is switched off. */
data class MuteDto(
    val kind: String,
    val sourceId: String,
    val until: Instant?,
)

/** `GET /v1/notifications/controls`: "urgent only" and the mutes of the caller in the active firm. */
data class ControlsDto(
    val urgentOnly: Boolean,
    val mutes: List<MuteDto>,
)

/** `PUT /v1/notifications/controls/urgent-only`. */
data class UrgentOnlyDto(
    val enabled: Boolean,
)

/** `PUT /v1/notifications/controls/mutes`: `kind` is `client` or `thread`, `sourceId` its id, `until` optional. */
data class MuteRequestDto(
    val kind: String,
    val sourceId: String,
    val until: Instant? = null,
)

/** One channel of one key in the firm's defaults: the firm's default (or the catalogue's), and whether the firm changed it. */
data class FirmDefaultChannelDto(
    val channel: String,
    val enabled: Boolean,
    val catalogueDefault: Boolean,
    val overridden: Boolean,
)

/** One catalogue key in the firm's defaults. A locked key has no default of the firm. */
data class FirmDefaultSettingDto(
    val eventKey: String,
    val audience: String,
    val label: String,
    val locked: Boolean,
    val channels: List<FirmDefaultChannelDto>,
)

/** `GET|PUT /v1/notifications/firm-defaults`. */
data class FirmDefaultsDto(
    val notifications: List<FirmDefaultSettingDto>,
)

/** `PUT /v1/notifications/firm-defaults`: what is left out stays as it is; `reset` goes back to the catalogue default. */
data class FirmDefaultsUpdateDto(
    val settings: List<SettingChangeDto> = emptyList(),
)

/** One channel of a sent notice: how its delivery stands (`scheduled`, `sent`, `failed`, ...) and since when. Codes only. */
data class SentChannelDto(
    val channel: String,
    val status: String,
    val at: Instant,
)

/** One notice the caller was sent (AF61): the key, when it was first made, whether the in-app copy was read, the app path and its channels. */
data class SentItemDto(
    val eventId: String,
    val eventKey: String,
    val at: Instant,
    val readAt: Instant?,
    /** The in-app copy's id in the inbox, for `POST /v1/notifications/inbox/{id}/read`; null when the notice has no in-app delivery. */
    val inboxItemId: String?,
    val link: String,
    val channels: List<SentChannelDto>,
)

/** `GET /v1/notifications/sent`. */
data class SentDto(
    val items: List<SentItemDto>,
)

/** One catalogue key as the portal's Notifications page shows it: texts in the asked language and each channel's default. */
data class CatalogueKeyDto(
    val key: String,
    val label: String,
    val title: String,
    val body: String,
    val smsText: String?,
    val channels: CatalogueChannelsDto,
)

/** The allowed channels of a key with their default; a channel the key does not allow is left out. */
data class CatalogueChannelsDto(
    val defaults: Map<String, Boolean>,
)

/** `GET /v1/notifications/catalogue`. */
data class CatalogueDto(
    val keys: List<CatalogueKeyDto>,
)
