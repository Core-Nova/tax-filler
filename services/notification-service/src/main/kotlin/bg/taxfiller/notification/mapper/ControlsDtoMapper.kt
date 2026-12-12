package bg.taxfiller.notification.mapper

import bg.taxfiller.notification.dto.ControlsDto
import bg.taxfiller.notification.dto.FirmDefaultChannelDto
import bg.taxfiller.notification.dto.FirmDefaultSettingDto
import bg.taxfiller.notification.dto.FirmDefaultsDto
import bg.taxfiller.notification.dto.FirmDefaultsUpdateDto
import bg.taxfiller.notification.dto.MuteDto
import bg.taxfiller.notification.dto.MuteRequestDto
import bg.taxfiller.notification.model.ChannelSetting
import bg.taxfiller.notification.model.Controls
import bg.taxfiller.notification.model.FirmDefaultChange
import bg.taxfiller.notification.model.FirmDefaultsView
import bg.taxfiller.notification.model.Mute
import bg.taxfiller.notification.model.MuteKind
import bg.taxfiller.notification.model.PreferenceRejectedException
import bg.taxfiller.notification.model.TemplateLocale
import java.util.UUID

/** Request and response shapes of mutes, "urgent only" and the firm's defaults to and from the domain. Rejects shapes the domain cannot hold. */
class ControlsDtoMapper(
    private val grid: NotificationDtoMapper,
) {
    fun toDto(controls: Controls): ControlsDto =
        ControlsDto(controls.urgentOnly, controls.mutes.map { MuteDto(it.kind.code, it.sourceId.toString(), it.until) })

    fun toMute(body: MuteRequestDto): Mute {
        val kind = MuteKind.fromCode(body.kind) ?: throw PreferenceRejectedException("unknown_mute_kind", "kind")
        return Mute(kind, uuid(body.sourceId, "sourceId"), body.until)
    }

    fun kind(code: String): MuteKind? = MuteKind.fromCode(code)

    private fun uuid(
        value: String,
        field: String,
    ): UUID = runCatching { UUID.fromString(value) }.getOrNull() ?: throw PreferenceRejectedException("invalid_id", field)

    fun toChanges(body: FirmDefaultsUpdateDto): List<FirmDefaultChange> =
        body.settings.mapIndexed { index, s ->
            val cell = grid.toCell(s, "settings[$index]")
            FirmDefaultChange(cell.key, cell.enabled)
        }

    fun toDto(
        view: FirmDefaultsView,
        locale: TemplateLocale,
    ): FirmDefaultsDto =
        FirmDefaultsDto(
            view.entries.map { entry ->
                FirmDefaultSettingDto(
                    entry.key,
                    entry.audience.code,
                    entry.label.getValue(locale),
                    entry.locked,
                    entry.defaults.map { (channel, catalogue) ->
                        val own = view.defaults.firstOrNull { it.matches(entry.key, channel.code) }
                        FirmDefaultChannelDto(
                            channel.code,
                            if (entry.locked) catalogue else own?.enabled ?: catalogue,
                            catalogue,
                            own != null && !entry.locked,
                        )
                    },
                )
            },
        )

    private fun ChannelSetting.matches(
        key: String,
        channelCode: String,
    ): Boolean = eventKey == key && channel.code == channelCode
}
