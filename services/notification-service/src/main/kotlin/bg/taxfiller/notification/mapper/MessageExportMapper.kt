package bg.taxfiller.notification.mapper

import bg.taxfiller.notification.dto.ExportMessageDto
import bg.taxfiller.notification.dto.NotificationExportDto
import bg.taxfiller.notification.entity.MessageLogEntity

/** Pure conversion of log rows to the export shape; leaves out ids of messages, failures and provider ids. */
class MessageExportMapper {
    fun toDto(rows: List<MessageLogEntity>) = NotificationExportDto(rows.map(::toDto))

    private fun toDto(row: MessageLogEntity) =
        ExportMessageDto(
            template = row.template,
            locale = row.locale,
            status = row.status,
            reason = row.reason,
            requestedAt = row.createdAt,
            updatedAt = row.updatedAt,
        )
}
