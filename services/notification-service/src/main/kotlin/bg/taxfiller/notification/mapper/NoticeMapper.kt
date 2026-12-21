package bg.taxfiller.notification.mapper

import bg.taxfiller.notification.entity.DeliveryEntity
import bg.taxfiller.notification.entity.DeviceTokenEntity
import bg.taxfiller.notification.entity.DigestEntity
import bg.taxfiller.notification.entity.MuteEntity
import bg.taxfiller.notification.entity.PreferenceEntity
import bg.taxfiller.notification.entity.SettingEntity
import bg.taxfiller.notification.model.AccountPreferences
import bg.taxfiller.notification.model.Channel
import bg.taxfiller.notification.model.ChannelSetting
import bg.taxfiller.notification.model.Delivery
import bg.taxfiller.notification.model.DeliveryStatus
import bg.taxfiller.notification.model.DeviceToken
import bg.taxfiller.notification.model.DigestSetting
import bg.taxfiller.notification.model.Mute
import bg.taxfiller.notification.model.MuteKind
import bg.taxfiller.notification.model.QuietHours
import bg.taxfiller.notification.model.TemplateLocale
import com.fasterxml.jackson.core.type.TypeReference
import com.fasterxml.jackson.databind.ObjectMapper
import java.util.UUID

/** Entity rows to domain models and back for preferences, devices and deliveries. Pure. */
class NoticeMapper(
    private val json: ObjectMapper,
) {
    fun toPreferences(
        accountId: UUID,
        row: PreferenceEntity?,
        settings: List<SettingEntity>,
        digest: DigestEntity? = null,
    ): AccountPreferences {
        val quiet = if (row?.quietStart != null && row.quietEnd != null) QuietHours(row.quietStart, row.quietEnd) else null
        return AccountPreferences(
            accountId,
            row?.let { TemplateLocale.fromCode(it.locale) } ?: TemplateLocale.BG,
            quiet,
            settings.mapNotNull { s -> Channel.fromCode(s.channel)?.let { ChannelSetting(s.eventKey, it, s.enabled) } },
            digest?.let { DigestSetting(it.hour, it.lastDay) },
        )
    }

    fun toSettings(rows: List<SettingEntity>): List<ChannelSetting> =
        rows.mapNotNull { s -> Channel.fromCode(s.channel)?.let { ChannelSetting(s.eventKey, it, s.enabled) } }

    fun toModel(row: MuteEntity): Mute? = MuteKind.fromCode(row.kind)?.let { Mute(it, row.sourceId, row.until) }

    fun toEntity(mute: Mute): MuteEntity = MuteEntity(mute.kind.code, mute.sourceId, mute.until)

    fun toEntity(preferences: AccountPreferences): PreferenceEntity =
        PreferenceEntity(preferences.accountId, preferences.locale.code, preferences.quietHours?.start, preferences.quietHours?.end)

    fun toEntity(setting: ChannelSetting): SettingEntity = SettingEntity(setting.eventKey, setting.channel.code, setting.enabled)

    fun toModel(row: DeliveryEntity): Delivery =
        Delivery(
            id = row.id,
            eventId = row.eventId,
            firmId = row.firmId,
            accountId = row.accountId,
            eventKey = row.eventKey,
            channel = Channel.fromCode(row.channel) ?: error("unknown channel in a delivery row"),
            status = DeliveryStatus.fromCode(row.status),
            attempts = row.attempts,
            refs = refsOf(row.refs),
            dueAt = row.dueAt,
            readAt = row.readAt,
            createdAt = row.createdAt,
        )

    fun toEntity(delivery: Delivery): DeliveryEntity =
        DeliveryEntity(
            id = delivery.id,
            eventId = delivery.eventId,
            firmId = delivery.firmId,
            accountId = delivery.accountId,
            eventKey = delivery.eventKey,
            channel = delivery.channel.code,
            status = delivery.status.code,
            attempts = delivery.attempts,
            refs = json.writeValueAsString(delivery.refs),
            dueAt = delivery.dueAt,
            readAt = delivery.readAt,
            createdAt = delivery.createdAt,
        )

    fun toModel(row: DeviceTokenEntity): DeviceToken = DeviceToken(row.id, row.accountId, row.platform, row.registeredAt, row.lastSeenAt)

    /** The ids a delivery row kept (its `refs` column). */
    fun refsOf(raw: String): Map<String, String> = json.readValue(raw, REFS)

    private companion object {
        val REFS = object : TypeReference<Map<String, String>>() {}
    }
}
