package bg.taxfiller.notification.mapper

import bg.taxfiller.notification.dto.CatalogueChannelsDto
import bg.taxfiller.notification.dto.CatalogueDto
import bg.taxfiller.notification.dto.CatalogueKeyDto
import bg.taxfiller.notification.dto.ChannelDeliveryDto
import bg.taxfiller.notification.dto.ChannelStateDto
import bg.taxfiller.notification.dto.DeviceDto
import bg.taxfiller.notification.dto.DigestDto
import bg.taxfiller.notification.dto.InboxItemDto
import bg.taxfiller.notification.dto.NotificationSettingDto
import bg.taxfiller.notification.dto.PreferencesDto
import bg.taxfiller.notification.dto.PreferencesUpdateDto
import bg.taxfiller.notification.dto.QuietHoursDto
import bg.taxfiller.notification.dto.SentChannelDto
import bg.taxfiller.notification.dto.SentDto
import bg.taxfiller.notification.dto.SentItemDto
import bg.taxfiller.notification.dto.SettingChangeDto
import bg.taxfiller.notification.model.AccountPreferences
import bg.taxfiller.notification.model.CatalogueEntry
import bg.taxfiller.notification.model.CatalogueListing
import bg.taxfiller.notification.model.Channel
import bg.taxfiller.notification.model.ChannelKey
import bg.taxfiller.notification.model.ChannelSetting
import bg.taxfiller.notification.model.Delivery
import bg.taxfiller.notification.model.DeviceToken
import bg.taxfiller.notification.model.DigestChange
import bg.taxfiller.notification.model.Notice
import bg.taxfiller.notification.model.PreferenceChange
import bg.taxfiller.notification.model.PreferenceRejectedException
import bg.taxfiller.notification.model.PreferencesView
import bg.taxfiller.notification.model.QuietHours
import bg.taxfiller.notification.model.SentNotice
import bg.taxfiller.notification.model.TemplateLocale
import java.time.LocalTime
import java.time.format.DateTimeFormatter
import java.time.format.DateTimeParseException

/** Request and response shapes of `/v1/notifications` to and from the domain. Rejects shapes the domain cannot hold. */
class NotificationDtoMapper {
    fun toDto(view: PreferencesView): PreferencesDto {
        val preferences = view.preferences
        return PreferencesDto(
            locale = preferences.locale.code,
            timeZone = QuietHours.ZONE.id,
            quietHours =
                preferences.quietHours?.let { QuietHoursDto(true, it.start.format(HH_MM), it.end.format(HH_MM)) }
                    ?: QuietHoursDto(false),
            digest = DigestDto(view.digestAvailable, preferences.digest != null, preferences.digest?.hour),
            notifications = view.entries.map { entry -> setting(preferences, entry, view.firmDefaults) },
            deliveries = view.lastDeliveries.map { ChannelDeliveryDto(it.channel.code, it.status.code, it.failure, it.at) },
        )
    }

    private fun setting(
        preferences: AccountPreferences,
        entry: CatalogueEntry,
        firmDefaults: List<ChannelSetting>,
    ) = NotificationSettingDto(
        eventKey = entry.key,
        audience = entry.audience.code,
        label = entry.label.getValue(preferences.locale),
        locked = entry.locked,
        channels =
            entry.defaults.keys.map { channel ->
                ChannelStateDto(
                    channel.code,
                    preferences.enabled(entry, channel, firmDefaults),
                    preferences.defaultFor(entry, channel, firmDefaults),
                    preferences.sourceOf(entry, channel, firmDefaults).code,
                )
            },
    )

    fun toChange(body: PreferencesUpdateDto): PreferenceChange {
        val locale = body.locale?.let { TemplateLocale.fromCode(it) ?: throw PreferenceRejectedException("unsupported_locale", "locale") }
        val cells = body.settings.mapIndexed { index, s -> toCell(s, "settings[$index]") }
        val quiet = body.quietHours
        return PreferenceChange(
            locale,
            quiet != null,
            quiet?.takeIf { it.enabled }?.let(::quietHours),
            cells.mapNotNull { cell -> cell.enabled?.let { ChannelSetting(cell.key.eventKey, cell.key.channel, it) } },
            cells.filter { it.enabled == null }.map { it.key },
            body.digest?.let { DigestChange(it.enabled, it.hour) },
        )
    }

    /** One switch of a request: its key and channel, and the value, null for a reset. Rejects an unknown channel or a missing value. */
    fun toCell(
        setting: SettingChangeDto,
        field: String,
    ): Cell {
        val channel = Channel.fromCode(setting.channel) ?: throw PreferenceRejectedException("unknown_channel", "$field.channel")
        if (!setting.reset && setting.enabled == null) throw PreferenceRejectedException("enabled_required", "$field.enabled")
        return Cell(ChannelKey(setting.eventKey, channel), if (setting.reset) null else setting.enabled)
    }

    /** A grid cell of a request: [enabled] null means back to the default. */
    data class Cell(
        val key: ChannelKey,
        val enabled: Boolean?,
    )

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
        InboxItemDto(
            id = delivery.id.toString(),
            eventKey = delivery.eventKey,
            title = notice.title,
            body = notice.body,
            path = notice.path,
            createdAt = delivery.createdAt,
            readAt = delivery.readAt,
            audience = notice.updateAudience?.code ?: InboxItemDto.ALL_ONLY,
        )

    fun toDto(notices: List<SentNotice>): SentDto =
        SentDto(
            notices.map { notice ->
                SentItemDto(
                    notice.eventId.toString(),
                    notice.eventKey,
                    notice.at,
                    notice.readAt,
                    notice.inboxItemId?.toString(),
                    notice.path,
                    notice.channels.map { SentChannelDto(it.channel.code, it.status.code, it.at) },
                )
            },
        )

    fun toCatalogueDto(listings: List<CatalogueListing>): CatalogueDto =
        CatalogueDto(
            listings.map {
                CatalogueKeyDto(
                    it.entry.key,
                    it.label,
                    it.text.title,
                    it.text.body,
                    it.smsText,
                    CatalogueChannelsDto(
                        it.entry.defaults.entries
                            .associate { (channel, on) -> channel.code to on },
                    ),
                )
            },
        )

    private companion object {
        val HH_MM: DateTimeFormatter = DateTimeFormatter.ofPattern("HH:mm")
        val HH_MM_TEXT = Regex("^[0-2][0-9]:[0-5][0-9]$")
    }
}
