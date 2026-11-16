package bg.taxfiller.notification.model

import java.util.UUID

/** A request to send one email, as the domain sees it. The address is used to deliver and never stored. */
data class EmailRequest(
    val messageId: String,
    val template: String,
    val locale: String,
    val userId: UUID,
    val email: String,
    val params: Map<String, String>,
    val reason: String,
)

/** What leaves the service through an [bg.taxfiller.notification.client.EmailSender]. */
data class OutgoingEmail(
    val to: String,
    val subject: String,
    val html: String,
    val text: String,
)

/** Lifecycle of one message in the log. `sent`, `refused` and `dead` are final. */
enum class MessageStatus(
    val code: String,
    val isFinal: Boolean,
) {
    PENDING("pending", false),
    FAILED("failed", false),
    SENT("sent", true),
    REFUSED("refused", true),
    DEAD("dead", true),
    ;

    companion object {
        fun fromCode(code: String): MessageStatus = entries.first { it.code == code }
    }
}

/** Why a request is turned down for good. Stored as the code; a redelivery would be refused again. */
enum class RefusalCode(
    val code: String,
) {
    UNKNOWN_TEMPLATE("unknown_template"),
    UNSUPPORTED_LOCALE("unsupported_locale"),
    PARAM_NOT_ALLOWED("param_not_allowed"),
    PARAM_MISSING("param_missing"),
    PARAM_INVALID("param_invalid"),
    INVALID_RECIPIENT("invalid_recipient"),
}

/** A request that must not be retried. Carries a code only: messages may be logged, so no values. */
class RefusedException(
    val refusal: RefusalCode,
) : RuntimeException(refusal.code)

/** Sending failed after all in-process retries; the message goes back to the queue. No cause text on purpose. */
class EmailDeliveryException : RuntimeException("email delivery failed")

/** A command that is not valid JSON of the expected shape; nothing useful can be logged or retried. */
class MalformedCommandException : RuntimeException("malformed command")
