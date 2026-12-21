package bg.taxfiller.conversation.model

import bg.taxfiller.web.ProblemException
import org.springframework.http.HttpStatus

/** One refused field: its name and a stable code (`required`, `not_found`, `immutable`, ...). Never its value. */
data class FieldProblem(
    val field: String,
    val code: String,
)

/**
 * 400 `validation_failed` raised by the service itself (a merged patch, a reference to another record, a list
 * filter), with the same `errors` member Spring's request validation writes.
 */
class ValidationFailedException(
    errors: List<FieldProblem>,
) : ProblemException(
        HttpStatus.BAD_REQUEST,
        "validation_failed",
        "Some fields are not valid",
        extensions = mapOf("errors" to errors.map { mapOf("field" to it.field, "code" to it.code) }),
    ) {
    constructor(field: String, code: String) : this(listOf(FieldProblem(field, code)))
}

/** 401 `invalid_signature`: the webhook's signature is missing or not the provider's, or its time is too far off. */
class InvalidSignatureException :
    ProblemException(HttpStatus.UNAUTHORIZED, "invalid_signature", "The request is not signed by the mail provider")

/** 413 `payload_too_large`: the inbound message is larger than the service takes. */
class PayloadTooLargeException : ProblemException(HttpStatus.PAYLOAD_TOO_LARGE, "payload_too_large", "The message is too large")

/** 503 `mail_unavailable`: the mail server did not take the e-mail; nothing was sent and the record did not change. */
class MailUnavailableException : ProblemException(HttpStatus.SERVICE_UNAVAILABLE, "mail_unavailable", "The e-mail could not be sent now")

/**
 * 409 `send_needs_check`: the e-mail was claimed for sending and no outcome was recorded, so the service will not send
 * it again by itself. A member checks whether it went out and moves it with `confirm_sent` or `confirm_not_sent`.
 */
class SendNeedsCheckException : ProblemException(HttpStatus.CONFLICT, "send_needs_check", "Check whether the e-mail was sent")

/**
 * 409 `send_in_progress` (the e-mail is being handed over right now: wait) or `send_accepted` (the mail server took it,
 * so it cannot be marked not sent): `confirm_not_sent` is refused.
 */
class SendNotSettledException(
    code: String,
) : ProblemException(HttpStatus.CONFLICT, code, "The e-mail cannot be marked as not sent")
