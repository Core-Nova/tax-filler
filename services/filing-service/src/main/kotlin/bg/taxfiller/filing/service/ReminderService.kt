package bg.taxfiller.filing.service

import bg.taxfiller.filing.client.EmailRequester
import bg.taxfiller.filing.config.ReminderProperties
import bg.taxfiller.filing.model.IdleCase
import bg.taxfiller.filing.model.ReminderKind
import bg.taxfiller.filing.repository.ReminderRepository
import bg.taxfiller.filing.repository.TaxpayerDetailsRepository
import bg.taxfiller.messaging.EmailRecipient
import bg.taxfiller.messaging.EmailRequested
import org.springframework.stereotype.Service
import java.time.Clock
import java.time.Duration
import java.util.UUID

/**
 * Reminder e-mails (U08, U09). The message holds a link into the app and nothing else: no document type, field, amount or
 * name. The address is the contact e-mail the taxpayer entered in "Your details" for the case; a case without one gets none.
 * Switched off by `taxfiller.filing.reminders.enabled` (the default); every request is idempotent (log row and message id).
 */
@Service
class ReminderService(
    private val repository: ReminderRepository,
    private val details: TaxpayerDetailsRepository,
    private val requester: EmailRequester,
    private val props: ReminderProperties,
    private val clock: Clock,
) {
    /** A document of [caseId] waits for checking: at most one mail an hour per person. Returns true when one was requested. */
    fun documentWaiting(
        caseId: UUID,
        taxpayerId: UUID,
        documentId: UUID,
    ): Boolean {
        if (!props.enabled) return false
        val email = contactEmail(caseId) ?: return false
        val now = clock.instant()
        if (!repository.claimOnce(taxpayerId, ReminderKind.DOCUMENT_READY.key, now, now.minus(props.documentGap))) return false
        val sent = request(ReminderKind.DOCUMENT_READY, "document_ready-$documentId", taxpayerId, email, props.documentPath)
        if (!sent) repository.release(taxpayerId, ReminderKind.DOCUMENT_READY.key)
        return sent
    }

    /** One pass over the idle open cases; returns how many reminders were requested. */
    fun sweepUnfinished(): Int {
        if (!props.enabled) return 0
        val now = clock.instant()
        val first = now.minus(props.firstAfter)
        val second = now.minus(props.secondAfter)
        val giveUp = now.minus(props.giveUpAfter)
        val firstWindow = repository.idleCases(second, first, props.batchSize).map { it to ReminderKind.RETURN_UNFINISHED_FIRST }
        val secondWindow = repository.idleCases(giveUp, second, props.batchSize).map { it to ReminderKind.RETURN_UNFINISHED_SECOND }
        return (firstWindow + secondWindow).count { (case, kind) -> remind(case, kind) }
    }

    private fun remind(
        case: IdleCase,
        kind: ReminderKind,
    ): Boolean {
        val email = contactEmail(case.caseId) ?: return false
        if (!repository.claimForActivity(case.caseId, kind.key, case.lastActivity)) return false
        val messageId = "${kind.key}-${case.caseId}-${case.lastActivity.epochSecond}"
        val sent = request(kind, messageId, case.taxpayerId, email, props.returnPath)
        if (!sent) repository.release(case.caseId, kind.key)
        return sent
    }

    private fun request(
        kind: ReminderKind,
        messageId: String,
        taxpayerId: UUID,
        email: String,
        path: String,
    ): Boolean =
        requester.request(
            EmailRequested(
                messageId = messageId,
                template = kind.template,
                locale = props.locale,
                recipient = EmailRecipient(taxpayerId, email),
                params = mapOf("link" to "${props.publicBaseUrl}$path"),
                reason = kind.reason,
            ),
        )

    private fun contactEmail(caseId: UUID): String? =
        details
            .find(caseId)
            ?.email
            ?.trim()
            ?.takeIf { it.isNotEmpty() }

    private val ReminderProperties.documentGap: Duration get() = Duration.ofHours(documentGapHours)
}
