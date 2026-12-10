package bg.taxfiller.notification.mapper

import bg.taxfiller.notification.dto.ChannelStateDto
import bg.taxfiller.notification.dto.DeviceDto
import bg.taxfiller.notification.dto.InboxItemDto
import bg.taxfiller.notification.dto.NotificationSettingDto
import bg.taxfiller.notification.dto.PreferencesDto
import bg.taxfiller.notification.dto.PreferencesUpdateDto
import bg.taxfiller.notification.dto.QuietHoursDto
import bg.taxfiller.notification.model.AccountPreferences
import bg.taxfiller.notification.model.CatalogueEntry
import bg.taxfiller.notification.model.Channel
import bg.taxfiller.notification.model.ChannelSetting
import bg.taxfiller.notification.model.Delivery
import bg.taxfiller.notification.model.DeviceToken
import bg.taxfiller.notification.model.Notice
import bg.taxfiller.notification.model.PreferenceChange
import bg.taxfiller.notification.model.PreferenceRejectedException
import bg.taxfiller.notification.model.QuietHours
import bg.taxfiller.notification.model.TemplateLocale
import java.time.LocalTime
import java.time.format.DateTimeFormatter
import java.time.format.DateTimeParseException

/** Request and response shapes of `/v1/notifications` to and from the domain. Rejects shapes the domain cannot hold. */
class NotificationDtoMapper {
    fun toDto(
        preferences: AccountPreferences,
        entries: List<CatalogueEntry>,
    ): PreferencesDto =
        PreferencesDto(
            locale = preferences.locale.code,
            timeZone = QuietHours.ZONE.id,
            quietHours =
                preferences.quietHours?.let { QuietHoursDto(true, it.start.format(HH_MM), it.end.format(HH_MM)) }
                    ?: QuietHoursDto(false),
            notifications = entries.map { entry -> setting(preferences, entry) },
        )

    private fun setting(
        preferences: AccountPreferences,
        entry: CatalogueEntry,
    ) = NotificationSettingDto(
        eventKey = entry.key,
        audience = entry.audience.code,
        label = entry.label.getValue(preferences.locale),
        locked = entry.locked,
        channels = entry.defaults.map { (channel, default) -> ChannelStateDto(channel.code, preferences.enabled(entry, channel), default) },
    )

    fun toChange(body: PreferencesUpdateDto): PreferenceChange {
        val locale = body.locale?.let { TemplateLocale.fromCode(it) ?: throw PreferenceRejectedException("unsupported_locale", "locale") }
        val settings =
            body.settings.mapIndexed { index, s ->
                val channel =
                    Channel.fromCode(s.channel) ?: throw PreferenceRejectedException("unknown_channel", "settings[$index].channel")
                ChannelSetting(s.eventKey, channel, s.enabled)
            }
        val quiet = body.quietHours
        return PreferenceChange(locale, quiet != null, quiet?.takeIf { it.enabled }?.let(::quietHours), settings)
    }

    private fun quietHours(dto: QuietHoursDto): QuietHours {
        val start = time(dto.start)
        val end = time(dto.end)
        if (start == null || end == null || start == end) throw PreferenceRejectedException("invalid_quiet_hours", "quietHours")
        return QuietHours(start, end)
    }

    private fun time(value: String?): LocalTime? =
        try {
            value?.takeIf { HH_MM_TEXT.matches(it) }?.let { LocalTime.parse(it, HH_MM) }
        } catch (_: DateTimeParseException) {
            null
        }

    fun toDto(device: DeviceToken): DeviceDto = DeviceDto(device.id.toString(), device.platform, device.registeredAt, device.lastSeenAt)

    fun toDto(
        delivery: Delivery,
        notice: Notice,
    ): InboxItemDto =
        InboxItemDto(delivery.id.toString(), delivery.eventKey, notice.title, notice.body, notice.path, delivery.createdAt, delivery.readAt)

    private companion object {
        val HH_MM: DateTimeFormatter = DateTimeFormatter.ofPattern("HH:mm")
        val HH_MM_TEXT = Regex("^[0-2][0-9]:[0-5][0-9]$")
    }
}
