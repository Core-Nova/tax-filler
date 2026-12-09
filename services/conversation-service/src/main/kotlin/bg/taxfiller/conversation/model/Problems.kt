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
