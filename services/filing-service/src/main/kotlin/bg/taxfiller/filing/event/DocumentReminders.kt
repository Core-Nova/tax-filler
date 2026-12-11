package bg.taxfiller.filing.event

import bg.taxfiller.filing.service.ReminderService
import org.slf4j.LoggerFactory
import org.springframework.stereotype.Component
import java.util.UUID

/** Called when a scanned document starts waiting for the taxpayer to check it (U08). Never throws: intake must not fail on a mail. */
@Component
class DocumentReminders(
    private val reminders: ReminderService,
) {
    private val log = LoggerFactory.getLogger(DocumentReminders::class.java)

    fun waiting(
        caseId: UUID,
        taxpayerId: UUID,
        documentId: UUID,
    ) {
        try {
            reminders.documentWaiting(caseId, taxpayerId, documentId)
        } catch (e: Exception) {
            log.warn("document reminder failed error={}", e.javaClass.simpleName)
        }
    }
}
