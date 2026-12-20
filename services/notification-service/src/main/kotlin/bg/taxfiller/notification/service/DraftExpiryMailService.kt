package bg.taxfiller.notification.service

import bg.taxfiller.notification.client.RecipientDirectory
import bg.taxfiller.notification.model.DraftExpiryMail
import bg.taxfiller.notification.model.DraftExpiryOutcome
import bg.taxfiller.notification.model.EmailRequest
import bg.taxfiller.notification.model.TemplateLocale
import bg.taxfiller.notification.repository.PreferenceRepository
import org.slf4j.LoggerFactory

/**
 * V17: e-mails the owner that an unfinished return will be deleted (template `draft_deletion_warning`, category
 * `transactional`: a deletion notice cannot be unsubscribed from). No flag of its own: filing-service publishes the event
 * only behind `privacy.draft_purge`, and a warning dropped here could never come back before the deletion. The address
 * comes from identity-service at send time ([RecipientDirectory], never stored or logged), the language from the
 * account's preferences (Bulgarian when none). [EmailDispatchService]'s message log makes a redelivery send nothing.
 */
class DraftExpiryMailService(
    private val directory: RecipientDirectory,
    private val preferences: PreferenceRepository,
    private val links: LinkBuilder,
    private val dispatch: EmailDispatchService,
) {
    private val log = LoggerFactory.getLogger(DraftExpiryMailService::class.java)

    /** Throws when identity-service cannot be asked or the provider failed, so the queue delivers the event again. */
    fun handle(mail: DraftExpiryMail): DraftExpiryOutcome {
        val email =
            directory
                .lookup(mail.taxpayerId)
                .email
                ?.trim()
                ?.takeIf { it.isNotEmpty() }
        if (email == null) {
            log.info("draft expiry mail not sent case={} outcome=no_address", mail.caseId)
            return DraftExpiryOutcome.NO_ADDRESS
        }
        dispatch.handle(
            EmailRequest(
                messageId = mail.messageId,
                template = DraftExpiryMail.TEMPLATE,
                locale = (preferences.find(mail.taxpayerId)?.locale?.let(TemplateLocale::fromCode) ?: TemplateLocale.BG).code,
                userId = mail.taxpayerId,
                email = email,
                params = mapOf("date" to mail.deleteOn.toString(), "link" to links.web(DraftExpiryMail.PATH)),
                reason = DraftExpiryMail.SUBJECT,
            ),
        )
        return DraftExpiryOutcome.DISPATCHED
    }
}
