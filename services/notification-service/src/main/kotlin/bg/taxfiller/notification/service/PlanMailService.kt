package bg.taxfiller.notification.service

import bg.taxfiller.notification.client.RecipientDirectory
import bg.taxfiller.notification.mapper.PlanMailMapper
import bg.taxfiller.notification.model.EmailRequest
import bg.taxfiller.notification.model.PlanMailEvent
import bg.taxfiller.notification.model.PlanMailOutcome
import bg.taxfiller.notification.model.TemplateLocale
import bg.taxfiller.notification.repository.PreferenceRepository
import org.slf4j.LoggerFactory

/**
 * E-mails the account holder the confirmation of a paid plan on a durable medium (V14): the contract with the right of
 * withdrawal, the receipt of a withdrawal statement, and the end of a contract (V42). The events carry no address: it
 * comes from identity-service at send time ([RecipientDirectory], never stored), the language from the account's
 * notification preferences (Bulgarian when it chose none). There is no flag and no preference check here: these are
 * legally required service messages. Sending goes through [EmailDispatchService], so the message log makes a
 * redelivered event, or the same purchase published twice, one mail.
 */
class PlanMailService(
    private val directory: RecipientDirectory,
    private val preferences: PreferenceRepository,
    private val mapper: PlanMailMapper,
    private val dispatch: EmailDispatchService,
) {
    private val log = LoggerFactory.getLogger(PlanMailService::class.java)

    /** Throws when identity-service cannot be asked or the provider failed, so the queue delivers the event again. */
    fun handle(event: PlanMailEvent): PlanMailOutcome {
        val email =
            directory
                .lookup(event.accountId)
                .email
                ?.trim()
                ?.takeIf { it.isNotEmpty() }
        if (email == null) {
            log.warn("plan mail not sent kind={} outcome=no_address", event.kind.template)
            return PlanMailOutcome.NO_ADDRESS
        }
        val locale = localeOf(event)
        dispatch.handle(
            EmailRequest(
                messageId = event.messageId,
                template = event.kind.template,
                locale = locale.code,
                userId = event.accountId,
                email = email,
                params = mapper.params(event, email, locale),
                reason = event.kind.subject,
            ),
        )
        return PlanMailOutcome.DISPATCHED
    }

    private fun localeOf(event: PlanMailEvent): TemplateLocale =
        preferences.find(event.accountId)?.locale?.let(TemplateLocale::fromCode) ?: TemplateLocale.BG
}
