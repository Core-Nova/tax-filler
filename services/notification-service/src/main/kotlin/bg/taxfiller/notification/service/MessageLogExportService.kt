package bg.taxfiller.notification.service

import bg.taxfiller.notification.entity.MessageLogEntity
import bg.taxfiller.notification.repository.MessageLogExportRepository
import bg.taxfiller.security.Principal
import bg.taxfiller.web.ForbiddenException
import org.slf4j.LoggerFactory
import java.util.UUID

/** "Export my data" (M14): the message log rows of the caller. The owner in person only; a delegate is refused. Only a count is logged. */
class MessageLogExportService(
    private val repository: MessageLogExportRepository,
) {
    private val log = LoggerFactory.getLogger(MessageLogExportService::class.java)

    fun export(principal: Principal): List<MessageLogEntity> {
        if (principal.isDelegated) throw ForbiddenException("owner_in_person_required")
        val owner = UUID.fromString(principal.subject)
        val rows = repository.listForUser(owner)
        log.info("data exported user={} messages={}", owner, rows.size)
        return rows
    }
}
