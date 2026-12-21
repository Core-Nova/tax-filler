package bg.taxfiller.billing.model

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

/** 422 `no_lines`: an invoice is issued without a line. */
class NoLinesException : ProblemException(HttpStatus.UNPROCESSABLE_ENTITY, "no_lines", "Add a line before issuing the invoice")

/** 503 `practice_unavailable`: the fee of an engagement could not be read because practice-service did not answer. */
class PracticeUnavailableException :
    ProblemException(HttpStatus.SERVICE_UNAVAILABLE, "practice_unavailable", "The engagement could not be read, try again shortly")

/** 422 `overpayment`: a recorded payment is more than what is still open on the invoice. */
class OverpaymentException : ProblemException(HttpStatus.UNPROCESSABLE_ENTITY, "overpayment", "The payment is more than what is still open")

/** 422 `series_started`: the first invoice number changes only until the firm's first number was given. */
class SeriesStartedException :
    ProblemException(
        HttpStatus.UNPROCESSABLE_ENTITY,
        "series_started",
        "The firm's invoice numbers have started; the first number is fixed",
    )

/** 401 `invalid_signature`: a webhook call is not signed by the payment provider, or its time is too far off. */
class InvalidSignatureException :
    ProblemException(HttpStatus.UNAUTHORIZED, "invalid_signature", "The request is not signed by the payment provider")

/** 413 `payload_too_large`: a webhook body is larger than the service takes. */
class PayloadTooLargeException : ProblemException(HttpStatus.PAYLOAD_TOO_LARGE, "payload_too_large", "The request is too large")

/** 503 `provider_unavailable`: the payment provider could not open a checkout now. */
class ProviderUnavailableException :
    ProblemException(HttpStatus.SERVICE_UNAVAILABLE, "provider_unavailable", "Online payment is not available now, try again shortly")

/** 409 `payment_in_progress`: the invoice already has a payment with a saved method waiting for its outcome (AF40). */
class PaymentInProgressException :
    ProblemException(HttpStatus.CONFLICT, "payment_in_progress", "A payment of this invoice is already on its way")

/** 422 `method_not_usable`: the saved method is not active, not a card or of another client group (AF40). */
class MethodNotUsableException :
    ProblemException(HttpStatus.UNPROCESSABLE_ENTITY, "method_not_usable", "This payment method cannot pay this invoice")

/**
 * 429 `reminder_rate_limited`: the invoice was reminded of too recently or too often. `nextAllowedAt` (an instant) is
 * when a reminder is allowed again, `retryAfterSeconds` the same as a wait, `reason` is `interval` or `cap`. No person.
 */
class ReminderRateLimitedException(
    wait: ReminderWait,
    retryAfterSeconds: Long,
) : ProblemException(
        HttpStatus.TOO_MANY_REQUESTS,
        "reminder_rate_limited",
        "This invoice was reminded of recently; try again later",
        extensions =
            mapOf(
                "nextAllowedAt" to wait.allowedAt.toString(),
                "retryAfterSeconds" to retryAfterSeconds,
                "reason" to wait.reason,
            ),
    )
