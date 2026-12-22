package bg.taxfiller.work.model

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

/** AF59: a job held (`holds`, today `aml`: the client is still a prospect) does not start (409 `job_on_hold`). */
class JobOnHoldException : ProblemException(HttpStatus.CONFLICT, "job_on_hold", "The job waits for the client to be accepted")

/** AF58: `…/later` with a day more than twelve months ahead (400 `until_too_far`). */
class UntilTooFarException : ProblemException(HttpStatus.BAD_REQUEST, "until_too_far", "The day is more than twelve months ahead")
