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
