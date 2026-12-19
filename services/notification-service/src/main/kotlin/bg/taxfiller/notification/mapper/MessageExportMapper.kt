package bg.taxfiller.notification.mapper

import bg.taxfiller.notification.dto.ExportChannelDto
import bg.taxfiller.notification.dto.ExportDigestDto
import bg.taxfiller.notification.dto.ExportEmailCategoryDto
import bg.taxfiller.notification.dto.ExportMessageDto
import bg.taxfiller.notification.dto.ExportMuteDto
import bg.taxfiller.notification.dto.ExportPreferencesDto
import bg.taxfiller.notification.dto.ExportQuietHoursDto
import bg.taxfiller.notification.dto.ExportTextsDto
import bg.taxfiller.notification.dto.ExportUrgentOnlyDto
import bg.taxfiller.notification.dto.NotificationExportDto
import bg.taxfiller.notification.entity.MessageLogEntity
import bg.taxfiller.notification.entity.PreferenceEntity
import bg.taxfiller.notification.model.PreferenceExport
import java.time.format.DateTimeFormatter

/**
 * Pure conversion of log rows and preference records to the export shape; leaves out ids of messages, failures and
 * provider ids, and has no field for a token or a number.
 */
class MessageExportMapper {
    private val hhmm = DateTimeFormatter.ofPattern("HH:mm")

    fun toDto(
        rows: List<MessageLogEntity>,
        preferences: PreferenceExport,
    ) = NotificationExportDto(rows.map(::toDto), toDto(preferences))

    private fun toDto(row: MessageLogEntity) =
        ExportMessageDto(
            template = row.template,
            locale = row.locale,
            status = row.status,
            reason = row.reason,
            requestedAt = row.createdAt,
            updatedAt = row.updatedAt,
        )

    private fun toDto(source: PreferenceExport) =
        ExportPreferencesDto(
            locale = source.preference?.locale,
            quietHours = source.preference?.let(::quietHours),
            channels = source.channels.map { ExportChannelDto(it.eventKey, it.channel, it.enabled) },
            email = source.email.map { ExportEmailCategoryDto(it.category, it.enabled) },
            texts = ExportTextsDto(source.viberOptIn),
            digest = source.digest?.let { ExportDigestDto(it.hour) },
            urgentOnly = source.urgentOnly.map { ExportUrgentOnlyDto(it.firmId.toString(), it.urgentOnly) },
            mutes = source.mutes.map { ExportMuteDto(it.firmId.toString(), it.kind, it.sourceId.toString(), it.until) },
        )

    private fun quietHours(preference: PreferenceEntity): ExportQuietHoursDto? {
        val start = preference.quietStart ?: return null
        val end = preference.quietEnd ?: return null
        return ExportQuietHoursDto(start.format(hhmm), end.format(hhmm))
    }
}
