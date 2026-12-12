package bg.taxfiller.notification.service

import bg.taxfiller.notification.model.EmailCategory
import bg.taxfiller.notification.model.FeatureFlags
import bg.taxfiller.notification.model.MessageStatus
import bg.taxfiller.notification.model.OutgoingEmail
import bg.taxfiller.notification.model.SendDecision
import bg.taxfiller.notification.model.SuppressionGate
import bg.taxfiller.notification.model.UnsubscribeTokens
import bg.taxfiller.notification.repository.EmailPreferenceRepository
import java.util.UUID

/** Where the unsubscribe links of the mails point: the public base URL of this service and the lifetime of a link. */
class UnsubscribeLinks(
    private val tokens: UnsubscribeTokens,
    private val baseUrl: String,
) {
    /** `List-Unsubscribe` and `List-Unsubscribe-Post` for an optional category; none when links cannot be made. */
    fun headers(
        accountId: UUID,
        category: EmailCategory,
    ): Map<String, String> {
        if (!category.optional || !tokens.available || baseUrl.isBlank()) return emptyMap()
        val url = "${baseUrl.trimEnd('/')}/v1/email/unsubscribe/${tokens.issue(accountId, category)}"
        return mapOf("List-Unsubscribe" to "<$url>", "List-Unsubscribe-Post" to "List-Unsubscribe=One-Click")
    }
}

/**
 * Decides, just before sending, whether a composed e-mail goes out (U11, U12): not when its address is on the
 * suppression list for its category (a hard bounce stops everything, a complaint everything but security mail), not
 * when the account unsubscribed from its category; otherwise with the unsubscribe headers of its category. Each part
 * has its own flag and does nothing while off.
 */
class EmailSendPolicy(
    private val suppression: SuppressionGate,
    private val preferences: EmailPreferenceRepository,
    private val links: UnsubscribeLinks,
    private val flags: FeatureFlags,
) {
    fun decide(
        accountId: UUID,
        email: OutgoingEmail,
    ): SendDecision {
        val reason = suppression.reasonFor(email.to)
        if (reason != null && reason.blocks(email.category)) return SendDecision.Withhold(MessageStatus.SUPPRESSED, reason.code)
        if (!flags.enabled(FeatureFlags.EMAIL_UNSUBSCRIBE, null)) return SendDecision.Send(emptyMap())
        if (email.category.optional &&
            email.category in preferences.disabled(accountId)
        ) {
            return SendDecision.Withhold(MessageStatus.UNSUBSCRIBED, "unsubscribed")
        }
        return SendDecision.Send(links.headers(accountId, email.category))
    }
}
