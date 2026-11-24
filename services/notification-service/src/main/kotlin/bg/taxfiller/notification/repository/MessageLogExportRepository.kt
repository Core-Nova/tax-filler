package bg.taxfiller.notification.repository

import bg.taxfiller.notification.entity.MessageLogEntity
import java.util.UUID

/** Read-only access for the owner's data export (M14): the log rows addressed to one user, oldest first. */
interface MessageLogExportRepository {
    fun listForUser(userId: UUID): List<MessageLogEntity>
}
