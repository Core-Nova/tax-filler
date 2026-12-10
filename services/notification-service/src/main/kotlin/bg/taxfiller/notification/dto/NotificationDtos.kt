package bg.taxfiller.notification.dto

import java.time.Instant

/** Quiet hours in Europe/Sofia, `HH:mm`; `enabled` false means none (start and end are then ignored). */
data class QuietHoursDto(
    val enabled: Boolean,
    val start: String? = null,
    val end: String? = null,
)

/** One channel of one key: whether it is on for the caller and what the catalogue default is. */
data class ChannelStateDto(
    val channel: String,
    val enabled: Boolean,
    val default: Boolean,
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
    val notifications: List<NotificationSettingDto>,
)

/** One switch in `PUT /v1/notifications/preferences`. */
data class SettingChangeDto(
    val eventKey: String,
    val channel: String,
    val enabled: Boolean,
)

/** `PUT /v1/notifications/preferences`: what is left out stays as it is. */
data class PreferencesUpdateDto(
    val locale: String? = null,
    val quietHours: QuietHoursDto? = null,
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
)

data class InboxDto(
    val items: List<InboxItemDto>,
)
