package bg.taxfiller.notification.service

import bg.taxfiller.notification.client.RecipientDirectory
import bg.taxfiller.notification.model.AccountKeys
import bg.taxfiller.notification.model.AccountNotice
import bg.taxfiller.notification.model.CaseMailEvent
import bg.taxfiller.notification.model.CaseMailKind
import bg.taxfiller.notification.model.CaseMailOutcome
import bg.taxfiller.notification.model.EmailRequest
import bg.taxfiller.notification.model.FeatureFlags
import bg.taxfiller.notification.model.TemplateLocale
import bg.taxfiller.notification.repository.PreferenceRepository
import org.slf4j.LoggerFactory

/**
 * E-mails the client when their accountant asked for documents or sent the return for approval (N12, N13), behind the
 * flag `email.accountant_network`. The events carry ids only: the address comes from identity-service at send time
 * ([RecipientDirectory], never stored), the language from the account's notification preferences (Bulgarian when it
 * chose none). Sending goes through [EmailDispatchService], so the message log makes a redelivered event send nothing.
 */
class CaseMailService(
    private val flags: FeatureFlags,
    private val directory: RecipientDirectory,
    private val preferences: PreferenceRepository,
    private val links: LinkBuilder,
    private val dispatch: EmailDispatchService,
    /** O05: the in-app and push notice that the return waits for approval; none in the tests that do not wire it. */
    private val notices: AccountNoticeService? = null,
) {
    private val log = LoggerFactory.getLogger(CaseMailService::class.java)

    /** Throws when identity-service cannot be asked or the provider failed, so the queue delivers the event again. */
    fun handle(event: CaseMailEvent): CaseMailOutcome {
        val outcome = send(event)
        if (outcome != CaseMailOutcome.DISPATCHED) {
            log.info("case mail not sent kind={} case={} outcome={}", event.kind.template, event.caseId, outcome.name.lowercase())
        }
        return outcome
    }

    private fun send(event: CaseMailEvent): CaseMailOutcome {
        if (!flags.enabled(FeatureFlags.ACCOUNTANT_NETWORK_EMAIL, null)) return CaseMailOutcome.FLAG_OFF
        if (event.actorId == event.taxpayerId) return CaseMailOutcome.OWN_ACTION
        tellApproval(event)
        val email =
            directory
                .lookup(event.taxpayerId)
                .email
                ?.trim()
                ?.takeIf { it.isNotEmpty() } ?: return CaseMailOutcome.NO_ADDRESS
        dispatch.handle(
            EmailRequest(
                messageId = event.messageId,
                template = event.kind.template,
                locale = localeOf(event),
                userId = event.taxpayerId,
                email = email,
                params = mapOf("link" to links.web(event.kind.path)),
                reason = event.kind.subject,
            ),
        )
        return CaseMailOutcome.DISPATCHED
    }

    /** The notice goes before the address is asked for: in-app and push need none, and a redelivery makes no second one. */
    private fun tellApproval(event: CaseMailEvent) {
        if (event.kind != CaseMailKind.AWAITING_APPROVAL) return
        notices?.handle(listOf(AccountNotice(event.subjectId, AccountKeys.APPROVAL_REQUESTED, event.taxpayerId)))
    }

    private fun localeOf(event: CaseMailEvent): String =
        (preferences.find(event.taxpayerId)?.locale?.let(TemplateLocale::fromCode) ?: TemplateLocale.BG).code
}
