package bg.taxfiller.notification.mapper

import bg.taxfiller.notification.dto.TextCostLineDto
import bg.taxfiller.notification.dto.TextCostsDto
import bg.taxfiller.notification.dto.TextSettingsDto
import bg.taxfiller.notification.model.TextCostSummary
import bg.taxfiller.notification.model.TextSettings

/** Pure conversion of the text models (AF21) to their public shapes. */
class TextDtoMapper {
    fun toDto(settings: TextSettings) = TextSettingsDto(settings.viberOptIn, settings.stopped, settings.hasPhone)

    fun toDto(summary: TextCostSummary) =
        TextCostsDto(
            summary.month,
            summary.from,
            summary.until,
            summary.lines.map { TextCostLineDto(it.channel.code, it.messages, it.segments, it.amount.toPlainString(), it.currency) },
        )
}
