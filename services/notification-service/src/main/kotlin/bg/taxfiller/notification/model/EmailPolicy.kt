package bg.taxfiller.notification.model

import java.time.Instant
import java.util.UUID

/**
 * What a template is for. [optional] categories can be unsubscribed from; the others cannot: a [SECURITY] mail
 * (address check, password, new sign-in, second factor) always has to reach the person, a [TRANSACTIONAL] one answers
 * something they or someone else just did (an invitation).
 */
enum class EmailCategory(
    val code: String,
    val optional: Boolean,
) {
    SECURITY("security", false),
    TRANSACTIONAL("transactional", false),
    REMINDERS("reminders", true),

    /** The daily digest of non-urgent notices (AF20); can be unsubscribed from without touching the reminders. */
    DIGEST("digest", true),
    ;

    companion object {
        fun fromCode(code: String): EmailCategory? = entries.firstOrNull { it.code == code }
    }
}

/** Why an address is on the suppression list. */
enum class SuppressionReason(
    val code: String,
) {
    HARD_BOUNCE("hard_bounce"),
    COMPLAINT("complaint"),
    ;

    /** A bounce means nothing arrives, so nothing is sent; a complaint stops everything except [EmailCategory.SECURITY]. */
    fun blocks(category: EmailCategory): Boolean = this == HARD_BOUNCE || category != EmailCategory.SECURITY

    companion object {
        fun fromCode(code: String): SuppressionReason? = entries.firstOrNull { it.code == code }
    }
}

/** The provider-neutral kinds of delivery event. A soft bounce is kept as seen and suppresses nothing. */
enum class EmailEventType(
    val code: String,
    val suppression: SuppressionReason?,
) {
    HARD_BOUNCE("hard_bounce", SuppressionReason.HARD_BOUNCE),
    SOFT_BOUNCE("soft_bounce", null),
    COMPLAINT("complaint", SuppressionReason.COMPLAINT),
    ;

    companion object {
        fun fromCode(code: String): EmailEventType? = entries.firstOrNull { it.code == code }
    }
}

/** One delivery event of the webhook. [address] is used to find the suppression row and is never stored or logged. */
data class EmailEvent(
    val eventId: String,
    val type: EmailEventType,
    val address: String,
    val providerMessageId: String?,
)

/** The raw webhook call: the signature covers the exact [body] bytes. */
class EmailEventCall(
    val timestamp: String?,
    val signature: String?,
    val body: ByteArray,
)

/** What an unsubscribe link names: the account, the category and the last moment it works. */
data class UnsubscribeClaim(
    val accountId: UUID,
    val category: EmailCategory,
    val expiresAt: Instant,
)

/** One category of the account's e-mail preferences. */
data class EmailCategoryState(
    val category: EmailCategory,
    val enabled: Boolean,
)

/** What to do with one e-mail about to be sent. */
sealed interface SendDecision {
    /** Send it, with these extra headers (`List-Unsubscribe` for optional categories). */
    data class Send(
        val headers: Map<String, String>,
    ) : SendDecision

    /** Do not send; [status] and [code] say how the log records it. */
    data class Withhold(
        val status: MessageStatus,
        val code: String,
    ) : SendDecision
}

/** A refusal of the webhook, the unsubscribe link or the e-mail preferences: a status, a stable code, at most a field name. Never a value. */
open class EmailRequestRefusedException(
    val status: Int,
    val code: String,
    val field: String? = null,
) : RuntimeException(code)

/** 401 `invalid_signature`: the webhook is not signed by the provider, is stale, or no secret is configured. */
class InvalidEmailEventSignatureException : EmailRequestRefusedException(UNAUTHORIZED, "invalid_signature")

/** 413 `payload_too_large`. */
class EmailEventTooLargeException : EmailRequestRefusedException(TOO_LARGE, "payload_too_large")

/** 400 `invalid_event`: the body is not an event of the documented shape. */
class InvalidEmailEventException : EmailRequestRefusedException(BAD_REQUEST, "invalid_event")

/** 503 `suppression_unavailable`: no key for the address hash is configured, so nothing can be recorded. */
class SuppressionUnavailableException : EmailRequestRefusedException(UNAVAILABLE, "suppression_unavailable")

/** 400 `invalid_token`: the unsubscribe link is damaged, expired or names nothing that can be unsubscribed. */
class InvalidUnsubscribeTokenException : EmailRequestRefusedException(BAD_REQUEST, "invalid_token")

/** 404: the flag of the feature is off. */
class EmailFeatureOffException : EmailRequestRefusedException(NOT_FOUND, "not_found")

/** 400 `validation_failed` for an e-mail preference change; [field] names the field, [reason] says why. */
class EmailPreferenceRejectedException(
    field: String,
    val reason: String,
) : EmailRequestRefusedException(BAD_REQUEST, "validation_failed", field)

private const val BAD_REQUEST = 400
private const val UNAUTHORIZED = 401
private const val NOT_FOUND = 404
private const val TOO_LARGE = 413
private const val UNAVAILABLE = 503
